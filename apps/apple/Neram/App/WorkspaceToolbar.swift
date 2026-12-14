import NeramKit
import SwiftUI

/// Workspace switching, shown on the top-level screens except Profile.
struct WorkspaceToolbar: ToolbarContent {
  var body: some ToolbarContent {
    ToolbarItem(placement: .navigation) {
      WorkspaceMenu()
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
      WorkspaceAvatar(name: current?.name ?? "")
    }
    .accessibilityLabel("Workspace: \(current?.name ?? "")")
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
        TextField("Name", text: $name)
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
