import Foundation
import Security

/// A Convex Auth session: a one-minute access token and the refresh token
/// that renews it.
public struct StoredSession: Codable, Sendable, Hashable {
  public var accessToken: String
  public var refreshToken: String
  /// `users:me`'s `userKey`: the ID that assignees and members use.
  public var userKey: String
  /// The workspace this session opens; `nil` until one is chosen.
  public var workspaceId: String?
}

/// Everything the app keeps between launches to stay signed in.
public struct StoredAuth: Codable, Sendable, Hashable {
  public var session: StoredSession?
  /// The secret code of a sign-in still open in the browser.
  public var pendingDeviceCode: String?
  public var pendingExpiresAt: Date?

  public init(
    session: StoredSession? = nil, pendingDeviceCode: String? = nil, pendingExpiresAt: Date? = nil
  ) {
    self.session = session
    self.pendingDeviceCode = pendingDeviceCode
    self.pendingExpiresAt = pendingExpiresAt
  }

  var isEmpty: Bool { session == nil && pendingDeviceCode == nil }
}

public protocol SessionStore: Sendable {
  /// The stored auth, or an empty one when there is none or it can't be read.
  func read() -> StoredAuth
  func write(_ auth: StoredAuth)
}

/// Keeps the session in the Keychain, on this device only.
public struct KeychainSessionStore: SessionStore {
  let service: String

  public init(service: String = (Bundle.main.bundleIdentifier ?? "Neram") + ".session") {
    self.service = service
  }

  private var item: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: "session",
      kSecUseDataProtectionKeychain as String: true,
    ]
  }

  public func read() -> StoredAuth {
    var query = item
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data,
      let auth = try? JSONDecoder().decode(StoredAuth.self, from: data)
    else { return StoredAuth() }
    return auth
  }

  public func write(_ auth: StoredAuth) {
    _ = SecItemDelete(item as CFDictionary)
    guard !auth.isEmpty, let data = try? JSONEncoder().encode(auth) else { return }
    var attributes = item
    attributes[kSecValueData as String] = data
    attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    _ = SecItemAdd(attributes as CFDictionary, nil)
  }
}

/// Keeps the session in memory only, for tests and previews.
public final class MemorySessionStore: SessionStore, @unchecked Sendable {
  private let lock = NSLock()
  private var auth: StoredAuth

  public init(_ auth: StoredAuth = StoredAuth()) {
    self.auth = auth
  }

  public func read() -> StoredAuth {
    lock.withLock { auth }
  }

  public func write(_ auth: StoredAuth) {
    lock.withLock { self.auth = auth }
  }
}
