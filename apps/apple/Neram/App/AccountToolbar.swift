import NeramKit
import SwiftUI

/// Workspace switching and the account menu, shown on every top-level screen.
struct AccountToolbar: ToolbarContent {
  var body: some ToolbarContent {
    ToolbarItem(placement: .navigation) {
      WorkspaceMenu()
    }
    ToolbarItem(placement: .primaryAction) {
      AccountMenu()
    }
  }
}

/// Lists the signed-in user's workspaces; picking one opens it.
private struct WorkspaceMenu: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @State private var workspaces = LiveQuery(Queries.myWorkspaces)
  @State private var creating = false

  private var current: WorkspaceSummary? {
    workspaces.value?.first { $0.organizationId == account.workspaceId }
  }

  var body: some View {
    Menu {
      ForEach(workspaces.value ?? []) { workspace in
        Button {
          account.useWorkspace(workspace.organizationId)
        } label: {
          if workspace.organizationId == account.workspaceId {
            Label(workspace.name, image: .vadivam("check"))
          } else {
            Text(workspace.name)
          }
        }
      }
      Divider()
      Button("New Workspace…", image: .vadivam("plus")) { creating = true }
    } label: {
      Label(current?.name ?? "Workspace", image: .vadivam("square-stack"))
        .labelStyle(.titleAndIcon)
    }
    .task { await workspaces.run(on: session.client) }
    .sheet(isPresented: $creating) { NewWorkspaceView() }
  }
}

private struct NewWorkspaceView: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @Environment(\.dismiss) private var dismiss
  @State private var name = ""
  @State private var action = Action()

  private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

  var body: some View {
    NavigationStack {
      Form {
        TextField("Workspace name", text: $name)
          .onChange(of: name) { _, value in
            if value.count > 80 { name = String(value.prefix(80)) }
          }
      }
      .formStyle(.grouped)
      .navigationTitle("New Workspace")
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button(action.isRunning ? "Creating…" : "Create") { Task { await create() } }
            .disabled(trimmed.isEmpty || action.isRunning || !session.isConnected)
        }
      }
      .actionAlert(action, title: "Couldn't create the workspace")
    }
  }

  private func create() async {
    let workspaceName = trimmed
    let finished = await action.run { () async throws(NeramError) in
      let created = try await session.client.run(Calls.createWorkspace(name: workspaceName))
      account.useWorkspace(created.organizationId)
    }
    if finished { dismiss() }
  }
}

/// Who is signed in, signing out, and deleting the account.
private struct AccountMenu: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @State private var me = LiveQuery(Queries.me)
  @State private var confirmingDelete = false
  @State private var action = Action()

  var body: some View {
    Menu {
      if let me = me.value ?? nil {
        Section {
          Text(me.email ?? "Signed in")
        }
      }
      Button("Sign Out", image: .vadivam("log-out")) {
        Task { await account.signOut() }
      }
      Button("Delete Account…", image: .vadivam("trash"), role: .destructive) {
        confirmingDelete = true
      }
    } label: {
      if let me = me.value ?? nil {
        UserAvatar(name: me.email ?? "?", size: 28)
      } else {
        Image(.vadivam("circle-user"))
      }
    }
    .accessibilityLabel("Account")
    .confirmationDialog(
      "Delete your account?", isPresented: $confirmingDelete, titleVisibility: .visible
    ) {
      Button("Delete Account", role: .destructive) { Task { await deleteAccount() } }
    } message: {
      Text(Self.deleteMessage)
    }
    .actionAlert(action, title: "Couldn't delete your account")
    .task { await me.run(on: session.client) }
  }

  private static let deleteMessage = """
    Workspaces where you're the only member are deleted. In shared ones, your comments \
    stay but show "Deleted user", and if you're the only admin, the longest-standing \
    member becomes admin. This can't be undone.
    """

  private func deleteAccount() async {
    let deleted = await action.run { () async throws(NeramError) in
      try await session.client.run(Calls.deleteAccount())
    }
    // The server already ended every session; this clears the stored one.
    if deleted { await account.signOut() }
  }
}
