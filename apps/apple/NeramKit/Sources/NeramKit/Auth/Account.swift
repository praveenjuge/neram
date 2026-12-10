import Foundation
import Observation

/// The signed-in account: a Convex Auth session kept in a ``SessionStore``.
///
/// Signing in happens in the app: ``sendCode(to:)`` emails a 6-digit code and
/// returns a secret that only this device holds, and ``signIn(email:code:deviceSecret:)``
/// trades the code and the secret for a session. A code read off the email is
/// useless anywhere else. See packages/convex/convex/emailCode.ts.
@MainActor
@Observable
public final class Account {
  public enum State: Equatable, Sendable {
    case loading
    /// `message` explains why the session ended, when it didn't end by choice.
    case signedOut(message: String?)
    case signedIn(userKey: String, workspaceId: String?)
  }

  public private(set) var state: State = .loading

  /// Refresh this long before the access token expires (tokens last a minute).
  static let refreshWindow: TimeInterval = 15

  private let http: ConvexHTTP
  private let store: any SessionStore
  private let now: @Sendable () -> Date
  @ObservationIgnored private var stored = StoredAuth()
  @ObservationIgnored private var refreshing: Task<String, any Error>?

  public init(
    http: ConvexHTTP, store: any SessionStore,
    now: @escaping @Sendable () -> Date = { Date() }
  ) {
    self.http = http
    self.store = store
    self.now = now
  }

  /// The signed-in user's `userKey`, the ID members and assignees use.
  public var userKey: String? {
    if case let .signedIn(userKey, _) = state { userKey } else { nil }
  }

  /// The workspace the app should open.
  public var workspaceId: String? {
    if case let .signedIn(_, workspaceId) = state { workspaceId } else { nil }
  }

  /// Reads the stored session. Call once at launch.
  public func load() {
    stored = store.read()
    publish()
  }

  /// Emails a sign-in code to `email`, and returns the secret that must come
  /// back with it.
  public func sendCode(to email: String) async throws(NeramError) -> String {
    let result = try await http.mutation(
      "emailCode:send", ["email": .string(email)], as: CodeSent.self)
    guard result.success, let deviceSecret = result.deviceSecret else {
      throw .server(ServerError(code: "CODE_NOT_SENT", message: result.message ?? ""))
    }
    return deviceSecret
  }

  /// Signs in with the emailed code.
  public func signIn(email: String, code: String, deviceSecret: String) async throws(NeramError) {
    let result = try await http.mutation(
      "emailCode:verify",
      ["email": .string(email), "code": .string(code), "deviceSecret": .string(deviceSecret)],
      as: CodeVerified.self)
    guard result.success, let tokens = result.tokens else {
      throw .server(ServerError(code: "INVALID_CODE", message: result.message ?? ""))
    }
    guard try await adopt(accessToken: tokens.accessToken, refreshToken: tokens.refreshToken)
    else { throw .unexpected("The code signed in no user.") }
  }

  /// Stores a new session, opening the workspace the server last used.
  /// Returns false when the tokens don't belong to a user.
  private func adopt(accessToken: String, refreshToken: String) async throws(NeramError) -> Bool {
    guard let me = try await http.query("users:me", token: accessToken, as: Me?.self) else {
      return false
    }
    let current = try? await http.query(
      "organizations:current", token: accessToken, as: CurrentWorkspace.self)
    save(
      StoredAuth(
        session: StoredSession(
          accessToken: accessToken, refreshToken: refreshToken, userKey: me.userKey,
          workspaceId: current?.organization.organizationId)))
    return true
  }

  /// A valid access token, refreshed when it's within ``refreshWindow`` of
  /// expiring. Throws ``NeramError/signedOut`` when there is no session or the
  /// server ended it.
  public func accessToken() async throws(NeramError) -> String {
    guard let session = stored.session else { throw .signedOut }
    if let expiry = Self.expiry(of: session.accessToken),
      expiry.timeIntervalSince(now()) > Self.refreshWindow
    {
      return session.accessToken
    }
    if let refreshing {
      do { return try await refreshing.value } catch { throw NeramError(error) }
    }
    let task = Task { () async throws -> String in try await self.refresh(session) }
    refreshing = task
    defer { refreshing = nil }
    do { return try await task.value } catch { throw NeramError(error) }
  }

  private func refresh(_ session: StoredSession) async throws(NeramError) -> String {
    let result = try await http.mutation(
      "auth:refreshSession", ["refreshToken": .string(session.refreshToken)],
      as: RefreshResult.self)
    // Signed out, or signed in again, while the refresh was running.
    guard let current = stored.session, current.refreshToken == session.refreshToken else {
      if let current = stored.session { return current.accessToken }
      throw .signedOut
    }
    guard result.kind == "rotated", let tokens = result.tokens else {
      save(StoredAuth(), message: "Your session ended. Sign in again.")
      throw .signedOut
    }
    var next = stored
    next.session?.accessToken = tokens.accessToken
    next.session?.refreshToken = tokens.refreshToken
    save(next)
    return tokens.accessToken
  }

  /// Remembers the workspace this session works in; the app then opens it.
  public func useWorkspace(_ workspaceId: String?) {
    guard var session = stored.session, session.workspaceId != workspaceId else { return }
    session.workspaceId = workspaceId
    var next = stored
    next.session = session
    save(next)
  }

  /// Forgets the session here and ends it on the server (best effort).
  public func signOut() async {
    let refreshToken = stored.session?.refreshToken
    save(StoredAuth())
    guard let refreshToken else { return }
    _ = try? await http.mutation(
      "auth:signOut", ["refreshToken": .string(refreshToken)], as: NoResult.self)
  }

  private func save(_ next: StoredAuth, message: String? = nil) {
    stored = next
    store.write(next)
    publish(message: message)
  }

  private func publish(message: String? = nil) {
    let next: State =
      if let session = stored.session {
        .signedIn(userKey: session.userKey, workspaceId: session.workspaceId)
      } else {
        .signedOut(message: message)
      }
    if next != state { state = next }
  }

  /// The JWT's `exp`.
  nonisolated static func expiry(of token: String) -> Date? {
    let parts = token.split(separator: ".")
    guard parts.count == 3 else { return nil }
    var payload = parts[1].replacingOccurrences(of: "-", with: "+")
      .replacingOccurrences(of: "_", with: "/")
    payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
    guard let data = Data(base64Encoded: payload),
      let claims = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let exp = claims["exp"] as? Double
    else { return nil }
    return Date(timeIntervalSince1970: exp)
  }
}

private struct CodeSent: Decodable {
  let success: Bool
  let deviceSecret: String?
  let message: String?
}

private struct CodeVerified: Decodable {
  let success: Bool
  let tokens: RefreshResult.Tokens?
  let message: String?
}

private struct RefreshResult: Decodable {
  struct Tokens: Decodable {
    let accessToken: String
    let refreshToken: String
  }

  let kind: String
  let tokens: Tokens?
}

private struct CurrentWorkspace: Decodable {
  struct Organization: Decodable {
    let organizationId: String
  }

  let organization: Organization
}
