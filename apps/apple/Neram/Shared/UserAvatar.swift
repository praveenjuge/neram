import NeramKit
import SwiftUI

/// Initials in a muted circle, like the web's UserAvatar.
struct UserAvatar: View {
  let name: String
  var size: CGFloat = 22

  var body: some View {
    Text(initials(name))
      .font(.system(size: size * 0.42, weight: .semibold))
      .foregroundStyle(.secondary)
      .frame(width: size, height: size)
      .background(.quaternary, in: .circle)
      .accessibilityHidden(true)
  }
}

/// The workspace's first letter on a rounded square, like the web's WorkspaceMark.
struct WorkspaceAvatar: View {
  let name: String
  var size: CGFloat = 28

  var body: some View {
    Text(name.trimmingCharacters(in: .whitespaces).prefix(1).uppercased().ifEmpty("?"))
      .font(.system(size: size * 0.5, weight: .semibold))
      .foregroundStyle(Color(.systemBackground))
      .frame(width: size, height: size)
      .background(.primary, in: .rect(cornerRadius: size * 0.25))
      .accessibilityHidden(true)
  }
}

extension String {
  fileprivate func ifEmpty(_ fallback: String) -> String { isEmpty ? fallback : self }
}

/// Every workspace member, loaded in full for pickers and mentions.
@MainActor
@Observable
final class Members {
  let query = PagedQuery(pageSize: 100, loadsAllPages: true) { Queries.members($0) }

  var all: [Member] { query.items }

  func run(on client: NeramClient) async {
    await query.run(on: client)
  }
}
