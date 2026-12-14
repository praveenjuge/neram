import NeramKit
import Observation
import SwiftUI

@MainActor
@Observable
final class DeepLinkRouter {
  private(set) var pending: DeepLink?
  var problem: String?
  private(set) var slugs: [String: String] = [:]

  func open(_ url: URL) {
    guard let link = DeepLink(url: url) else { return }
    problem = nil
    pending = link.slug == nil ? nil : link
  }

  func take(forWorkspace workspaceId: String?) -> DeepLink? {
    guard let link = pending, let workspaceId, let slug = slugs[workspaceId], link.slug == slug
    else { return nil }
    pending = nil
    return link
  }

  func switchWorkspaceIfNeeded(account: Account, client: NeramClient) async {
    guard let link = pending, let slug = link.slug, account.userKey != nil else { return }
    do {
      let workspaces = try await client.fetch(Queries.myWorkspaces)
      guard isCurrent(link) else { return }
      slugs = Dictionary(
        workspaces.map { ($0.organizationId, $0.slug) }, uniquingKeysWith: { first, _ in first })
      guard let match = workspaces.first(where: { $0.slug == slug }) else {
        pending = nil
        problem = "You're not a member of that workspace, or it no longer exists."
        return
      }
      account.useWorkspace(match.organizationId)
    } catch {
      guard isCurrent(link) else { return }
      pending = nil
      problem = error.localizedDescription
    }
  }

  private func isCurrent(_ link: DeepLink) -> Bool {
    !Task.isCancelled && pending == link
  }
}

extension View {
  func deepLinkAlert(_ router: DeepLinkRouter) -> some View {
    alert(
      "Couldn't Open Link",
      isPresented: Binding(
        get: { router.problem != nil }, set: { if !$0 { router.problem = nil } })
    ) {
      Button("OK", role: .cancel) {}
    } message: {
      Text(router.problem ?? "")
    }
  }
}
