import Foundation

public struct DeepLink: Hashable, Sendable {
  public enum Destination: Hashable, Sendable {
    case dashboard
    case project(DocumentID, task: DocumentID?, comment: DocumentID?)
    case tasks(task: DocumentID?)
    case sprints
    case activity
    case archived
  }

  public var slug: String?
  public var destination: Destination

  public static let host = "neram.praveenjuge.com"

  public init?(url: URL) {
    guard url.scheme == "https", url.host()?.lowercased() == Self.host,
      let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
    else { return nil }
    let parts = components.path.split(separator: "/").map(String.init)
    guard parts.first == "w" else { return nil }
    guard parts.count > 1 else {
      self.init(slug: nil, destination: .dashboard)
      return
    }
    let slug = parts[1]
    guard Self.isValidSlug(slug) else { return nil }
    let query = Dictionary(
      (components.queryItems ?? []).compactMap { item in
        item.value.flatMap(Self.documentID).map { (item.name, $0) }
      },
      uniquingKeysWith: { first, _ in first })

    let destination: Destination
    switch parts.dropFirst(2).first {
    case "projects":
      guard parts.count > 3, let projectId = Self.documentID(parts[3]) else {
        destination = .dashboard
        break
      }
      let task = query["task"]
      destination = .project(projectId, task: task, comment: task == nil ? nil : query["comment"])
    case "tasks": destination = .tasks(task: query["task"])
    case "sprints": destination = .sprints
    case "activity": destination = .activity
    case "archived": destination = .archived
    default: destination = .dashboard
    }
    self.init(slug: slug, destination: destination)
  }

  public init(slug: String?, destination: Destination) {
    self.slug = slug
    self.destination = destination
  }

  static func isValidSlug(_ slug: String) -> Bool {
    slug.wholeMatch(of: /[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?/) != nil
  }

  static func documentID(_ value: String) -> DocumentID? {
    value.wholeMatch(of: /[a-z0-9]{16,64}/) != nil ? value : nil
  }
}
