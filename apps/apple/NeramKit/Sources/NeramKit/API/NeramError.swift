import ConvexMobile
import Foundation

public struct ServerError: Codable, Sendable, Hashable {
  public var code: String
  public var message: String
  public var field: String?
  public var latestValue: String?
  public var unfinishedCount: Double?
  public var totalSubtasks: Double?
  public var completedSubtasks: Double?
  public var subtaskCount: Double?
  public var commentCount: Double?
}

public enum NeramError: Error, LocalizedError, Sendable, Hashable {
  case server(ServerError)
  case signedOut
  case unexpected(String)

  public init(_ error: any Error) {
    if let error = error as? NeramError {
      self = error
      return
    }
    if case let .ConvexError(data) = error as? ClientError {
      if let payload = try? JSONDecoder().decode(ServerError.self, from: Data(data.utf8)) {
        self = .server(payload)
      } else {
        self = .unexpected(data)
      }
      return
    }
    self = .unexpected(String(describing: error))
  }

  public var code: String? {
    if case let .server(payload) = self { return payload.code }
    return nil
  }

  public var errorDescription: String? {
    switch self {
    case let .server(payload): payload.message
    case .signedOut: "Sign in to continue."
    case .unexpected: "Something went wrong. Try again."
    }
  }
}
