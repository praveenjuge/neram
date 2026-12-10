import NeramKit
import Observation
import SwiftUI

/// Holds the Universal Link being opened until the app can show it. A link
/// to another workspace switches to it first (the same path as the workspace
/// menu), then ``MainView`` opens the page.
@MainActor
@Observable
final class DeepLinkRouter {
  private(set) var pending: DeepLink?
  /// Why the last link couldn't open, shown once.
  var problem: String?
  /// Workspace slugs by ID, from the last lookup.
  private(set) var slugs: [String: String] = [:]

  func open(_ url: URL) {
    guard let link = DeepLink(url: url) else { return }
    problem = nil
    // The workspace picker link only brings the app forward.
    pending = link.slug == nil ? nil : link
  }

  /// Takes the pending link if it belongs to the open workspace.
  func take(forWorkspace workspaceId: String?) -> DeepLink? {
    guard let link = pending, let workspaceId, let slug = slugs[workspaceId], link.slug == slug
    else { return nil }
    pending = nil
    return link
  }

  /// Looks up the link's workspace and makes it the open one when it isn't
  /// already. Signed-out users keep the link until they sign in. Runs from
  /// `.task(id:)`, so a newer link cancels this one; results for a replaced
  /// link are ignored.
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
  /// Shows why a link couldn't open.
  func deepLinkAlert(_ router: DeepLinkRouter) -> some View {
    alert(
      "Couldn't open that link",
      isPresented: Binding(
        get: { router.problem != nil }, set: { if !$0 { router.problem = nil } })
    ) {
      Button("OK", role: .cancel) {}
    } message: {
      Text(router.problem ?? "")
    }
  }
}
