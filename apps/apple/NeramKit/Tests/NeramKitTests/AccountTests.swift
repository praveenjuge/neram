import Foundation
import Testing

@testable import NeramKit

/// An unsigned JWT with the given claims; only the payload matters here.
func jwt(_ claims: [String: Any]) throws -> String {
  let payload = try JSONSerialization.data(withJSONObject: claims)
    .base64EncodedString()
    .replacingOccurrences(of: "+", with: "-")
    .replacingOccurrences(of: "/", with: "_")
    .replacingOccurrences(of: "=", with: "")
  return "eyJhbGciOiJSUzI1NiJ9.\(payload).signature"
}

/// Answers Convex HTTP calls by function name and records them.
final class FakeConvex: @unchecked Sendable {
  private let lock = NSLock()
  private var handlers: [String: ([String: Any], String?) -> Any?] = [:]
  private(set) var calls: [String] = []

  func on(_ path: String, _ handler: @escaping ([String: Any], String?) -> Any?) {
    lock.withLock { handlers[path] = handler }
  }

  var http: ConvexHTTP {
    ConvexHTTP(deploymentURL: URL(string: "https://example.convex.cloud")!) { request in
      try self.answer(request)
    }
  }

  private func answer(_ request: URLRequest) throws -> Data {
    let body = try JSONSerialization.jsonObject(with: request.httpBody ?? Data()) as! [String: Any]
    let path = body["path"] as! String
    let args = body["args"] as? [String: Any] ?? [:]
    let token = request.value(forHTTPHeaderField: "Authorization")?
      .replacingOccurrences(of: "Bearer ", with: "")
    let handler = lock.withLock {
      calls.append(path)
      return handlers[path]
    }
    guard let handler else {
      return try JSONSerialization.data(withJSONObject: [
        "status": "error", "errorMessage": "No handler for \(path)",
      ])
    }
    let value = handler(args, token) ?? NSNull()
    return try JSONSerialization.data(
      withJSONObject: ["status": "success", "value": value], options: [.fragmentsAllowed])
  }
}

@MainActor
struct AccountTests {
  let now = Date(timeIntervalSince1970: 1_000_000)

  func makeAccount(_ server: FakeConvex, store: MemorySessionStore = MemorySessionStore())
    -> Account
  {
    let now = now
    let account = Account(
      http: server.http, store: store, clientName: "Neram for iPhone", now: { now })
    account.load()
    return account
  }

  func signedInServer() throws -> FakeConvex {
    let server = FakeConvex()
    let access = try jwt(["exp": 1_000_060, "sub": "session_1"])
    server.on("deviceAuth:start") { args, _ in
      #expect(args["returnToApp"] as? Bool == true)
      #expect(args["clientName"] as? String == "Neram for iPhone")
      return [
        "deviceCode": "secret-device-code", "userCode": "ABCD-EFGH",
        "verificationUri": "https://neram.test/device",
        "verificationUriComplete": "https://neram.test/device?code=ABCD-EFGH",
        "expiresIn": 600, "interval": 5,
      ]
    }
    server.on("deviceAuth:poll") { args, _ in
      #expect(args["deviceCode"] as? String == "secret-device-code")
      return [
        "status": "approved", "accessToken": access, "refreshToken": "refresh-1",
        "refreshTokenExpiresAt": 2_000_000_000,
      ]
    }
    server.on("users:me") { _, token in
      #expect(token == access)
      return ["userId": "u1", "userKey": "user_legacy", "name": "Ada", "email": "ada@example.com"]
    }
    server.on("organizations:current") { _, _ in
      ["organization": ["organizationId": "org_acme"]]
    }
    return server
  }

  @Test func signsInThroughTheBrowserAndKeepsTheSession() async throws {
    let server = try signedInServer()
    let store = MemorySessionStore()
    let account = makeAccount(server, store: store)
    #expect(account.state == .signedOut(message: nil))

    let url = try await account.startSignIn()
    #expect(url.absoluteString == "https://neram.test/device?code=ABCD-EFGH")
    #expect(account.state == .signingIn)

    try await account.finishSignIn()
    #expect(account.state == .signedIn(userKey: "user_legacy", workspaceId: "org_acme"))
    #expect(account.userKey == "user_legacy")

    // A relaunch reads the same session back.
    let relaunched = makeAccount(server, store: store)
    #expect(relaunched.state == .signedIn(userKey: "user_legacy", workspaceId: "org_acme"))
    #expect(store.read().pendingDeviceCode == nil)
  }

  @Test func aPendingRequestKeepsWaitingAndADeniedOneEnds() async throws {
    let server = try signedInServer()
    var status = "pending"
    server.on("deviceAuth:poll") { _, _ in ["status": status] }
    let account = makeAccount(server)
    _ = try await account.startSignIn()

    try await account.finishSignIn()
    #expect(account.state == .signingIn)

    status = "denied"
    try await account.finishSignIn()
    #expect(account.state == .signedOut(message: "Sign-in was cancelled in the browser."))
  }

  @Test func anExpiredRequestEndsWithoutAsking() async throws {
    let server = try signedInServer()
    let store = MemorySessionStore(
      StoredAuth(pendingDeviceCode: "old", pendingExpiresAt: now.addingTimeInterval(-1)))
    let account = makeAccount(server, store: store)
    #expect(account.state == .signingIn)
    try await account.finishSignIn()
    #expect(account.state == .signedOut(message: Account.expiredMessage))
    #expect(!server.calls.contains("deviceAuth:poll"))
  }

  @Test func refreshesNearExpiryAndSignsOutWhenTheSessionEnds() async throws {
    let server = FakeConvex()
    let fresh = try jwt(["exp": 1_000_060])
    let stale = try jwt(["exp": 1_000_010])
    let store = MemorySessionStore(
      StoredAuth(
        session: StoredSession(
          accessToken: fresh, refreshToken: "r1", userKey: "u", workspaceId: nil)))
    let account = makeAccount(server, store: store)

    // More than 15 seconds left: no refresh.
    #expect(try await account.accessToken() == fresh)
    #expect(server.calls.isEmpty)

    store.write(
      StoredAuth(
        session: StoredSession(
          accessToken: stale, refreshToken: "r1", userKey: "u", workspaceId: "org_1")))
    account.load()
    server.on("auth:refreshSession") { args, _ in
      #expect(args["refreshToken"] as? String == "r1")
      return [
        "kind": "rotated",
        "tokens": [
          "accessToken": fresh, "refreshToken": "r2", "refreshTokenExpiresAt": 2_000_000_000,
          "userId": "u1",
        ],
      ]
    }
    #expect(try await account.accessToken() == fresh)
    #expect(store.read().session?.refreshToken == "r2")
    #expect(store.read().session?.workspaceId == "org_1")

    store.write(
      StoredAuth(
        session: StoredSession(
          accessToken: stale, refreshToken: "r2", userKey: "u", workspaceId: "org_1")))
    account.load()
    server.on("auth:refreshSession") { _, _ in ["kind": "noSession"] }
    await #expect(throws: NeramError.signedOut) { try await account.accessToken() }
    #expect(account.state == .signedOut(message: "Your session ended. Sign in again."))
    #expect(store.read() == StoredAuth())
  }

  @Test func switchingWorkspacesAndSigningOut() async throws {
    let server = FakeConvex()
    var ended: String?
    server.on("auth:signOut") { args, _ in
      ended = args["refreshToken"] as? String
      return nil
    }
    let store = MemorySessionStore(
      StoredAuth(
        session: StoredSession(
          accessToken: try jwt(["exp": 1_000_060]), refreshToken: "r1", userKey: "u",
          workspaceId: nil)))
    let account = makeAccount(server, store: store)
    #expect(account.workspaceId == nil)

    account.useWorkspace("org_2")
    #expect(account.state == .signedIn(userKey: "u", workspaceId: "org_2"))
    #expect(store.read().session?.workspaceId == "org_2")

    await account.signOut()
    #expect(account.state == .signedOut(message: nil))
    #expect(store.read() == StoredAuth())
    #expect(ended == "r1")
  }
}

struct ConvexHTTPTests {
  @Test func decodesValuesAndServerErrors() throws {
    let value: [String] = try ConvexHTTP.decode(
      Data(#"{"status":"success","value":["a","b"]}"#.utf8))
    #expect(value == ["a", "b"])

    let none: Me? = try ConvexHTTP.decode(Data(#"{"status":"success","value":null}"#.utf8))
    #expect(none == nil)

    #expect(throws: NeramError.self) {
      let _: String = try ConvexHTTP.decode(
        Data(
          #"{"status":"error","errorMessage":"x","errorData":{"code":"FORBIDDEN","message":"No"}}"#
            .utf8))
    }
    do {
      let _: String = try ConvexHTTP.decode(
        Data(
          #"{"status":"error","errorMessage":"x","errorData":{"code":"FORBIDDEN","message":"No"}}"#
            .utf8))
      Issue.record("Expected an error")
    } catch {
      #expect(error.code == "FORBIDDEN")
      #expect(error.localizedDescription == "No")
    }
    do {
      let _: String = try ConvexHTTP.decode(
        Data(#"{"status":"error","errorMessage":"Server Error"}"#.utf8))
      Issue.record("Expected an error")
    } catch {
      #expect(error == .unexpected("Server Error"))
    }
  }
}

struct SessionAuthTests {
  @Test func refreshesFifteenSecondsBeforeExpiry() throws {
    let now = Date(timeIntervalSince1970: 1_000_000)
    let token = try jwt(["exp": 1_000_060])
    #expect(SessionAuth.refreshDelay(for: token, now: now) == 45)
  }

  @Test func neverRefreshesSoonerThanFiveSeconds() throws {
    let now = Date(timeIntervalSince1970: 1_000_000)
    let expired = try jwt(["exp": 999_000])
    #expect(SessionAuth.refreshDelay(for: expired, now: now) == 5)
  }

  @Test func unreadableTokensFallBackToFortyFiveSeconds() {
    #expect(SessionAuth.refreshDelay(for: "not-a-jwt") == 45)
    #expect(Account.expiry(of: "a.b.c") == nil)
  }

  @Test func failedRefreshesBackOffUpToThirtySeconds() {
    #expect(SessionAuth.retryDelay(afterFailures: 1) == 2)
    #expect(SessionAuth.retryDelay(afterFailures: 3) == 8)
    #expect(SessionAuth.retryDelay(afterFailures: 12) == 30)
  }
}
