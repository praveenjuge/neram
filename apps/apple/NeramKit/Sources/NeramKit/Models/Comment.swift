import Foundation

public struct Mention: Codable, Sendable, Hashable {
  public var utf16Start: Double
  public var utf16Length: Double
  public var subject: String
  public var label: String

  public init(utf16Start: Int, utf16Length: Int, subject: String, label: String) {
    self.utf16Start = Double(utf16Start)
    self.utf16Length = Double(utf16Length)
    self.subject = subject
    self.label = label
  }

  enum CodingKeys: String, CodingKey {
    case utf16Start = "start"
    case utf16Length = "length"
    case subject, label
  }
}

public struct TaskComment: Codable, Sendable, Hashable, Identifiable {
  public var id: DocumentID
  public var taskId: DocumentID
  public var parentCommentId: DocumentID?
  public var rootCommentId: DocumentID?
  public var authorSubject: String
  public var authorName: String
  public var body: String
  public var mentions: [Mention]
  public var createdAt: Double
  public var updatedAt: Double
  public var deletedAt: Double?

  public var createdDate: Date { Date(convexMilliseconds: createdAt) }
  public var isDeleted: Bool { deletedAt != nil }
  public var isEdited: Bool { updatedAt > createdAt }

  enum CodingKeys: String, CodingKey {
    case id = "_id"
    case taskId, parentCommentId, rootCommentId, authorSubject, authorName
    case body, mentions, createdAt, updatedAt, deletedAt
  }
}

public struct CommentAncestry: Codable, Sendable, Hashable {
  public var taskId: DocumentID
  public var comments: [TaskComment]
  public var nextCommentId: DocumentID?
}
