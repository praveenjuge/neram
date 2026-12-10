import Foundation

/// Calls Convex functions over HTTP (`/api/mutation`, `/api/query`), outside
/// the WebSocket client. Signing in and refreshing a session have to work
/// before there is an authenticated connection.
public struct ConvexHTTP: Sendable {
  /// Sends a request and returns the response body. Replaced in tests.
  public typealias Transport = @Sendable (URLRequest) async throws -> Data

  let deploymentURL: URL
  let transport: Transport

  public init(deploymentURL: URL, transport: Transport? = nil) {
    self.deploymentURL = deploymentURL
    self.transport =
      transport ?? { request in
        let (data, _) = try await URLSession.shared.data(for: request)
        return data
      }
  }

  func mutation<Value: Decodable>(
    _ name: String, _ args: [String: Arg] = [:], token: String? = nil,
    as type: Value.Type = Value.self
  ) async throws(NeramError) -> Value {
    try await call("mutation", name, args, token)
  }

  func query<Value: Decodable>(
    _ name: String, _ args: [String: Arg] = [:], token: String? = nil,
    as type: Value.Type = Value.self
  ) async throws(NeramError) -> Value {
    try await call("query", name, args, token)
  }

  private func call<Value: Decodable>(
    _ kind: String, _ name: String, _ args: [String: Arg], _ token: String?
  ) async throws(NeramError) -> Value {
    var request = URLRequest(url: deploymentURL.appending(path: "api/\(kind)"))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    if let token {
      request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    }
    let data: Data
    do {
      request.httpBody = try JSONEncoder().encode(RequestBody(path: name, args: .object(args)))
      data = try await transport(request)
    } catch {
      throw .unexpected(String(describing: error))
    }
    return try Self.decode(data)
  }

  /// Reads Convex's `{ status, value }` / `{ status, errorMessage, errorData }`
  /// envelope. A Neram `ConvexError` payload becomes ``NeramError/server(_:)``.
  static func decode<Value: Decodable>(_ data: Data) throws(NeramError) -> Value {
    let decoder = JSONDecoder()
    guard let envelope = try? decoder.decode(Envelope.self, from: data) else {
      throw .unexpected("Convex sent a response the app couldn't read.")
    }
    guard envelope.status == "success" else {
      if let payload = envelope.errorData { throw .server(payload) }
      throw .unexpected(envelope.errorMessage ?? "Convex returned an error.")
    }
    do {
      return try decoder.decode(Success<Value>.self, from: data).value
    } catch {
      throw .unexpected(String(describing: error))
    }
  }
}

private struct RequestBody: Encodable {
  let path: String
  let args: Arg
  let format = "json"
}

private struct Envelope: Decodable {
  let status: String
  let errorMessage: String?
  let errorData: ServerError?

  enum CodingKeys: String, CodingKey {
    case status, errorMessage, errorData
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    status = try container.decode(String.self, forKey: .status)
    errorMessage = try? container.decodeIfPresent(String.self, forKey: .errorMessage)
    errorData = try? container.decodeIfPresent(ServerError.self, forKey: .errorData)
  }
}

private struct Success<Value: Decodable>: Decodable {
  let value: Value
}

extension Arg: Encodable {
  public func encode(to encoder: Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case let .string(value): try container.encode(value)
    case let .number(value): try container.encode(value)
    case let .bool(value): try container.encode(value)
    case .null: try container.encodeNil()
    case let .array(values): try container.encode(values)
    case let .object(fields): try container.encode(fields)
    }
  }
}
