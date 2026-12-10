import NeramKit
import SwiftUI

/// Signed out → sign in on the web. Signed in without a workspace → the
/// workspace picker. Otherwise the app, once Convex has opened the workspace.
struct RootView: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @Environment(DeepLinkRouter.self) private var links

  var body: some View {
    content
      .task(id: LinkSwitch(link: links.pending, user: account.userKey)) {
        await links.switchWorkspaceIfNeeded(account: account, client: session.client)
      }
      .deepLinkAlert(links)
      .task(id: Identity(userId: account.userKey, organizationId: account.workspaceId)) {
        CrashReporting.setUser(id: account.userKey)
        await session.update(userId: account.userKey, organizationId: account.workspaceId)
      }
      .task { await session.watchConnection() }
      .task { await UITestSignIn.runIfRequested(account) }
  }

  @ViewBuilder private var content: some View {
    switch account.state {
    case .loading:
      ProgressView()
    case .signedOut(let message):
      SignInView(message: message)
    case .signingIn:
      WaitingForBrowserView()
    case .signedIn(_, nil):
      WorkspacePickerView()
    case .signedIn(_, let workspaceId?):
      switch session.phase {
      case .idle, .activating:
        ProgressView("Opening your workspace…")
      case .failed(let message):
        WorkspaceUnavailableView(message: message)
      case .ready where session.activeWorkspaceId == workspaceId:
        MainView()
          .id(workspaceId)
      case .ready:
        // Another workspace was chosen; Convex is about to open it.
        ProgressView("Opening your workspace…")
      }
    }
  }
}

private struct LinkSwitch: Equatable {
  var link: DeepLink?
  var user: String?
}

private struct Identity: Equatable {
  var userId: String?
  var organizationId: String?
}

private struct WorkspaceUnavailableView: View {
  let message: String
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session

  var body: some View {
    ContentUnavailableView {
      Label("Couldn't open this workspace", largeVadivam: "triangle-exclamation-point")
    } description: {
      Text(message)
    } actions: {
      Button("Try Again") {
        Task {
          await session.retry(userId: account.userKey, organizationId: account.workspaceId)
        }
      }
      .buttonStyle(.borderedProminent)
      Button("Choose Another Workspace") { account.useWorkspace(nil) }
      Button("Sign Out", role: .destructive) { Task { await account.signOut() } }
    }
  }
}
