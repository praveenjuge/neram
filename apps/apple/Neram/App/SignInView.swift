import AuthenticationServices
import NeramKit
import SwiftUI

/// Signing in happens on the web: the app opens the device approval page in a
/// web authentication session, the person signs in there (password, email
/// code, or a session they already have) and approves this app, and the page
/// returns to `neram://auth`. The link carries no secret; ``Account`` then
/// collects the session with the device code only it holds.
enum SignIn {
  static let callbackScheme = "neram"

  static func isCallback(_ url: URL) -> Bool {
    url.scheme == callbackScheme && url.host() == "auth"
  }
}

struct SignInView: View {
  let message: String?
  @Environment(Account.self) private var account
  @Environment(\.webAuthenticationSession) private var webAuthenticationSession
  @State private var action = Action()

  var body: some View {
    ContentUnavailableView {
      Label("Neram", systemImage: "checklist")
    } description: {
      VStack(spacing: 8) {
        Text("Plan projects and Sprints with your team.")
        if let message {
          Text(message).foregroundStyle(.secondary)
        }
      }
    } actions: {
      Button(action.isRunning ? "Signing In…" : "Sign In") { Task { await signIn() } }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .disabled(action.isRunning)
        .accessibilityIdentifier("signIn")
      Text("You'll sign in on neram.praveenjuge.com, then come back here.")
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
    .actionAlert(action, title: "Couldn't sign in")
  }

  private func signIn() async {
    await action.run { () async throws(NeramError) in
      let url = try await account.startSignIn()
      do {
        _ = try await webAuthenticationSession.authenticate(
          using: url, callbackURLScheme: SignIn.callbackScheme)
      } catch {
        // The sheet closed without returning: check once in case the
        // request was answered anyway, then drop it.
        try await account.finishSignIn()
        if account.state == .signingIn { account.cancelSignIn() }
        return
      }
      try await account.finishSignIn()
    }
  }
}

/// A sign-in is still open: the app was closed or the page hasn't answered yet.
struct WaitingForBrowserView: View {
  @Environment(Account.self) private var account
  @Environment(\.scenePhase) private var scenePhase
  @State private var action = Action()

  var body: some View {
    ContentUnavailableView {
      Label("Finish signing in", systemImage: "safari")
    } description: {
      Text("Approve Neram in the browser, then come back here.")
    } actions: {
      Button("I've Approved It") { Task { await check() } }
        .buttonStyle(.borderedProminent)
        .disabled(action.isRunning)
      Button("Start Over", role: .cancel) { account.cancelSignIn() }
    }
    .task { await check() }
    .onChange(of: scenePhase) { _, phase in
      if phase == .active { Task { await check() } }
    }
    .actionAlert(action, title: "Couldn't sign in")
  }

  private func check() async {
    await action.run { () async throws(NeramError) in try await account.finishSignIn() }
  }
}

/// Signed in, no workspace open yet: pick one or create one.
struct WorkspacePickerView: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @State private var workspaces = LiveQuery(Queries.myWorkspaces)
  @State private var name = ""
  @State private var action = Action()

  var body: some View {
    NavigationStack {
      Form {
        Section("Your workspaces") {
          if let list = workspaces.value {
            if list.isEmpty {
              Text("You're not in a workspace yet. Create one to start.")
                .foregroundStyle(.secondary)
            }
            ForEach(list) { workspace in
              Button {
                account.useWorkspace(workspace.organizationId)
              } label: {
                LabeledContent(workspace.name, value: workspace.slug)
              }
            }
          } else if let error = workspaces.error {
            Text(error.localizedDescription).foregroundStyle(.secondary)
          } else {
            ProgressView()
          }
        }
        Section {
          TextField("Workspace name", text: $name)
            .onChange(of: name) { _, value in
              if value.count > 80 { name = String(value.prefix(80)) }
            }
            .onSubmit { Task { await create() } }
          Button(action.isRunning ? "Creating…" : "Create Workspace") {
            Task { await create() }
          }
          .disabled(trimmed.isEmpty || action.isRunning)
        } header: {
          Text("New workspace")
        } footer: {
          Text("To join someone else's workspace, ask an admin to invite your email.")
        }
      }
      .formStyle(.grouped)
      .navigationTitle("Choose a Workspace")
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Sign Out") { Task { await account.signOut() } }
        }
      }
    }
    .task {
      try? await session.client.connect()
      await workspaces.run(on: session.client)
    }
    .actionAlert(action, title: "Couldn't create the workspace")
  }

  private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

  private func create() async {
    let workspaceName = trimmed
    guard !workspaceName.isEmpty else { return }
    await action.run { () async throws(NeramError) in
      let created = try await session.client.run(Calls.createWorkspace(name: workspaceName))
      account.useWorkspace(created.organizationId)
    }
  }
}
