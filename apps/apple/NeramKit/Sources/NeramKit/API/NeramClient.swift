import Combine
@preconcurrency import ConvexMobile
import Foundation

@MainActor
public final class NeramClient {
  public let convex: ConvexClientWithAuth<String>
  private let cache: QueryCache
  private var scope = WorkspaceScope.detached

  private struct WorkspaceScope: Equatable {
    static let detached = WorkspaceScope(generation: 0, workspaceId: nil)

    let generation: Int
    let workspaceId: String?

    func next(workspaceId: String?) -> WorkspaceScope {
      WorkspaceScope(generation: generation + 1, workspaceId: workspaceId)
    }
  }

  public init(deploymentURL: String, account: Account, cache: QueryCache = QueryCache()) {
    self.convex = ConvexClientWithAuth(
      deploymentUrl: deploymentURL, authProvider: SessionAuth(account: account))
    self.cache = cache
  }

  public func activate(workspaceId: String) async throws(NeramError) {
    scope = scope.next(workspaceId: nil)
    try await connect()
    _ = try await run(Calls.setActiveWorkspace(workspaceId))
    scope = scope.next(workspaceId: workspaceId)
  }

  public func connect() async throws(NeramError) {
    if case let .failure(error) = await convex.login() {
      throw NeramError(error)
    }
  }

  public func fetch<Value>(_ query: Query<Value>) async throws(NeramError) -> Value {
    try await connect()
    do {
      let updates = convex.subscribe(
        to: query.name, with: query.args.encodable, yielding: Value.self
      ).values
      for try await value in updates {
        return value
      }
    } catch {
      throw NeramError(error)
    }
    throw .unexpected("No result for \(query.name).")
  }

  public func signOut() async {
    scope = scope.next(workspaceId: nil)
    await convex.logout()
    cache.clear()
  }

  public func observe<Value>(
    _ query: Query<Value>, cached: Bool = true, _ onValue: (Value) -> Void
  ) async throws(NeramError) {
    let subscribedScope = scope
    let workspaceId = subscribedScope.workspaceId
    if cached, let workspaceId,
      let snapshot = cache.read(Value.self, key: query.key, scope: workspaceId)
    {
      onValue(snapshot)
    }
    let updates = convex.subscribe(
      to: query.name, with: query.args.encodable, yielding: Value.self
    ).values
    do {
      for try await value in updates {
        guard subscribedScope == scope else { return }
        onValue(value)
        if cached, let workspaceId { cache.write(value, key: query.key, scope: workspaceId) }
      }
    } catch {
      if error is CancellationError { return }
      throw NeramError(error)
    }
  }

  @discardableResult
  public func run<Value>(_ call: Call<Value>) async throws(NeramError) -> Value {
    do {
      switch call.kind {
      case .mutation:
        return try await convex.mutation(call.name, with: call.args.encodable)
      case .action:
        return try await convex.action(call.name, with: call.args.encodable)
      }
    } catch {
      throw NeramError(error)
    }
  }

  public func watchConnection(_ onChange: (Bool) -> Void) async {
    // Map inside the loop, not with Combine operators: ConvexMobile publishes
    // on its WebSocket thread, and a closure written here is main-actor
    // isolated, so running it there trips Swift's isolation check.
    var last: Bool?
    for await state in convex.watchWebSocketState().values {
      let connected = state == .connected
      if connected != last {
        last = connected
        onChange(connected)
      }
    }
  }
}
