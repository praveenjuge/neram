import Foundation
import Observation

/// The signed-in account: a Convex Auth session kept in a ``SessionStore``.
///
/// Signing in uses the web's device approval page (`/device`) in a web
/// authentication session. ``startSignIn()`` asks the backend for a request
/// and returns the page to open. The person approves it and picks a workspace,
/// and the page sends them back to `neram://auth`. ``finishSignIn()`` then
/// collects the session with the secret device code, which never leaves the
/// app, so a link that opens `neram://` carries nothing worth stealing. The CLI
/// signs in the same way; see packages/convex/convex/deviceAuth.ts.
@MainActor
@Observable
public final class Account {
  public enum State: Equatable, Sendable {
    case loading
    /// `message` explains why the last sign-in or session ended, when it
    /// didn't end by choice.
    case signedOut(message: String?)
    /// A sign-in is open in the browser.
    case signingIn
    case signedIn(userKey: String, workspaceId: String?)
  }

  public private(set) var state: State = .loading

  /// Refresh this long before the access token expires (tokens last a minute).
  static let refreshWindow: TimeInterval = 15
  static let expiredMessage = "The sign-in expired. Try again."

  private let http: ConvexHTTP
  private let store: any SessionStore
  private let clientName: String
  private let now: @Sendable () -> Date
  @ObservationIgnored private var stored = StoredAuth()
  @ObservationIgnored private var finishing: Task<Void, any Error>?
  @ObservationIgnored private var refreshing: Task<String, any Error>?

  public init(
    http: ConvexHTTP, store: any SessionStore, clientName: String,
    now: @escaping @Sendable () -> Date = { Date() }
  ) {
    self.http = http
    self.store = store
    self.clientName = String(clientName.prefix(80))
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

  /// Starts a sign-in and returns the page to open in the browser.
  public func startSignIn() async throws(NeramError) -> URL {
    let started = try await http.mutation(
      "deviceAuth:start", ["clientName": .string(clientName), "returnToApp": true],
      as: DeviceStart.self)
    guard let url = URL(string: started.verificationUriComplete) else {
      throw .unexpected("The sign-in page link is invalid.")
    }
    var next = stored
    next.pendingDeviceCode = started.deviceCode
    next.pendingExpiresAt = now().addingTimeInterval(started.expiresIn)
    save(next)
    return url
  }

  /// Collects the session once the person has answered in the browser. Safe
  /// to call any number of times (when the sign-in sheet closes, when
  /// `neram://auth` opens the app, and when it returns to the foreground):
  /// while the request is unanswered, the state stays ``State/signingIn``.
  public func finishSignIn() async throws(NeramError) {
    if let finishing {
      do { return try await finishing.value } catch { throw NeramError(error) }
    }
    let task = Task { () async throws -> Void in try await self.poll() }
    finishing = task
    defer { finishing = nil }
    do { try await task.value } catch { throw NeramError(error) }
  }

  private func poll() async throws(NeramError) {
    guard let deviceCode = stored.pendingDeviceCode else { return }
    if (stored.pendingExpiresAt ?? .distantPast) <= now() {
      return endSignIn(Self.expiredMessage)
    }
    let result = try await http.mutation(
      "deviceAuth:poll", ["deviceCode": .string(deviceCode)], as: DevicePoll.self)
    guard stored.pendingDeviceCode == deviceCode else { return }
    switch result.status {
    case "approved":
      guard let accessToken = result.accessToken, let refreshToken = result.refreshToken else {
        return endSignIn("Couldn't finish signing in. Try again.")
      }
      do {
        guard try await adopt(accessToken: accessToken, refreshToken: refreshToken) else {
          return endSignIn("Couldn't finish signing in. Try again.")
        }
      } catch {
        // The request is used up, so a retry can only start over.
        endSignIn("Couldn't finish signing in. Check your connection and try again.")
      }
    case "denied":
      endSignIn("Sign-in was cancelled in the browser.")
    case "expired":
      endSignIn(Self.expiredMessage)
    default:
      // "pending" or "slow_down": not answered yet.
      break
    }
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

  /// Signs in the App Review demo account with its secret code, without the
  /// browser. Only the screenshot UI test uses this; people sign in on the web.
  public func signIn(reviewEmail: String, code: String) async throws(NeramError) {
    let tokens = try await http.mutation(
      "review:signIn", ["email": .string(reviewEmail), "code": .string(code)],
      as: RefreshResult.Tokens.self)
    guard try await adopt(accessToken: tokens.accessToken, refreshToken: tokens.refreshToken)
    else { throw .unexpected("The demo account has no user.") }
  }

  /// Abandons a sign-in that is still open in the browser.
  public func cancelSignIn() {
    endSignIn(nil)
  }

  private func endSignIn(_ message: String?) {
    var next = stored
    next.pendingDeviceCode = nil
    next.pendingExpiresAt = nil
    save(next, message: message)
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
      } else if stored.pendingDeviceCode != nil {
        .signingIn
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

private struct DeviceStart: Decodable {
  let deviceCode: String
  let verificationUriComplete: String
  let expiresIn: Double
}

private struct DevicePoll: Decodable {
  let status: String
  let accessToken: String?
  let refreshToken: String?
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
