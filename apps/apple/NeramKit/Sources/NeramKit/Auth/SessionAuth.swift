import ConvexMobile
import Foundation
import Synchronization

/// Access tokens last about a minute. The Convex client only asks for a new
/// one after its socket drops, so this provider refreshes ahead of expiry, like
/// convex-js, and pushes each token through `onIdToken`.
public final class SessionAuth: AuthProvider, Sendable {
  public typealias T = String

  static let refreshLead: TimeInterval = 15

  private let account: Account

  private let refresh = Mutex(RefreshSlot())

  private struct RefreshSlot {
    private(set) var generation = 0
    private var task: Task<Void, Never>?

    mutating func release() {
      task?.cancel()
      task = nil
      generation += 1
    }

    mutating func claim() -> Int {
      release()
      return generation
    }

    mutating func fill(_ task: Task<Void, Never>, claimedAs generation: Int) {
      if generation == self.generation { self.task = task } else { task.cancel() }
    }
  }

  public init(account: Account) {
    self.account = account
  }

  public func login(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> String {
    try await start(onIdToken: onIdToken)
  }

  public func loginFromCache(onIdToken: @Sendable @escaping (String?) -> Void) async throws
    -> String
  {
    try await start(onIdToken: onIdToken)
  }

  public func logout() async throws {
    refresh.withLock { $0.release() }
  }

  public func extractIdToken(from authResult: String) -> String { authResult }

  private func start(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> String {
    let token = try await account.accessToken()
    let generation = refresh.withLock { $0.claim() }
    let task = Task { [weak self] in
      guard let self else { return }
      await self.keepFresh(after: token, generation: generation, onIdToken: onIdToken)
    }
    refresh.withLock { $0.fill(task, claimedAs: generation) }
    return token
  }

  private func keepFresh(
    after token: String, generation: Int, onIdToken: @Sendable @escaping (String?) -> Void
  ) async {
    var delay = Self.refreshDelay(for: token)
    var failures = 0
    while true {
      try? await Task.sleep(for: .seconds(delay))
      guard isCurrent(generation) else { return }
      do {
        let next = try await account.accessToken()
        guard isCurrent(generation) else { return }
        onIdToken(next)
        failures = 0
        delay = Self.refreshDelay(for: next)
      } catch NeramError.signedOut {
        return
      } catch {
        failures += 1
        delay = Self.retryDelay(afterFailures: failures)
      }
    }
  }

  private func isCurrent(_ generation: Int) -> Bool {
    !Task.isCancelled && refresh.withLock { $0.generation == generation }
  }

  static func retryDelay(afterFailures failures: Int) -> TimeInterval {
    min(30, pow(2, Double(min(failures, 5))))
  }

  static func refreshDelay(for token: String, now: Date = .now) -> TimeInterval {
    guard let expiry = Account.expiry(of: token) else { return 45 }
    return max(5, expiry.timeIntervalSince(now) - refreshLead)
  }
}
