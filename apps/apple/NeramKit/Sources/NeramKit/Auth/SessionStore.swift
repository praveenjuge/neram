import Foundation
import Security

public struct StoredSession: Codable, Sendable, Hashable {
  public var accessToken: String
  public var refreshToken: String
  public var userKey: String
  public var workspaceId: String?
}

public struct StoredAuth: Codable, Sendable, Hashable {
  public var session: StoredSession?

  public init(session: StoredSession? = nil) {
    self.session = session
  }

  var isEmpty: Bool { session == nil }
}

public protocol SessionStore: Sendable {
  func read() -> StoredAuth
  func write(_ auth: StoredAuth)
}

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
