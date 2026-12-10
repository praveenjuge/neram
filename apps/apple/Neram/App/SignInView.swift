import NeramKit
import SwiftUI

/// Sign in with an emailed 6-digit code, without leaving the app.
struct SignInView: View {
  let message: String?
  @Environment(Account.self) private var account
  @State private var email = ""
  @State private var code = ""
  @State private var sent: Sent?
  @State private var error: String?
  @State private var isWorking = false
  @FocusState private var focus: Field?

  private enum Field { case email, code }

  private struct Sent: Equatable {
    let email: String
    let deviceSecret: String
  }

  var body: some View {
    VStack(spacing: 32) {
      VStack(spacing: 12) {
        Image(.logo)
          .resizable()
          .frame(width: 80, height: 80)
          .clipShape(.rect(cornerRadius: 18, style: .continuous))
          .accessibilityHidden(true)
        Text(sent == nil ? "Neram" : "Enter Code")
          .font(.largeTitle.bold())
        if let sent {
          Text(sent.email)
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .truncationMode(.middle)
        }
      }

      VStack(spacing: 12) {
        if sent == nil { emailField } else { codeField }

        if let shown = error ?? (sent == nil ? message : nil) {
          Text(shown)
            .font(.footnote)
            .foregroundStyle(.red)
            .multilineTextAlignment(.center)
        }

        Button {
          Task { await submit() }
        } label: {
          Group {
            if isWorking {
              ProgressView()
            } else {
              Text(sent == nil ? "Continue" : "Sign In")
            }
          }
          .frame(maxWidth: .infinity)
        }
        .buttonStyle(.glassProminent)
        .controlSize(.large)
        .disabled(!canSubmit)
        .accessibilityIdentifier("continue")

        if sent != nil {
          HStack(spacing: 24) {
            Button("Resend Code") { Task { await resend() } }
            Button("Change Email") { reset() }
          }
          .font(.subheadline)
          .disabled(isWorking)
        }
      }
    }
    .frame(maxWidth: 360)
    .padding(24)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .animation(.default, value: sent)
    .onAppear { focus = .email }
    .onChange(of: code) { _, value in
      let digits = String(value.filter(\.isNumber).prefix(6))
      if digits != value {
        code = digits
      } else if digits.count == 6 {
        Task { await submit() }
      }
    }
  }

  private var emailField: some View {
    TextField("Email", text: $email)
      .textContentType(.emailAddress)
      #if os(iOS)
        .keyboardType(.emailAddress)
        .textInputAutocapitalization(.never)
      #endif
      .autocorrectionDisabled()
      .submitLabel(.continue)
      .onSubmit { Task { await submit() } }
      .fieldBackground()
      .focused($focus, equals: .email)
      .accessibilityIdentifier("email")
  }

  private var codeField: some View {
    TextField("Code", text: $code)
      .textContentType(.oneTimeCode)
      #if os(iOS)
        .keyboardType(.numberPad)
      #endif
      .font(.title2.monospacedDigit().weight(.semibold))
      .tracking(code.isEmpty ? 0 : 4)
      .multilineTextAlignment(.center)
      .fieldBackground()
      .focused($focus, equals: .code)
      .onAppear { focus = .code }
      .accessibilityIdentifier("code")
  }

  private var trimmedEmail: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

  private var canSubmit: Bool {
    guard !isWorking else { return false }
    return sent == nil ? trimmedEmail.contains("@") : code.count == 6
  }

  private func submit() async {
    guard canSubmit else { return }
    if let sent {
      await work { () async throws(NeramError) in
        try await account.signIn(email: sent.email, code: code, deviceSecret: sent.deviceSecret)
      }
      if error != nil { code = "" }
    } else {
      let address = trimmedEmail
      await work { () async throws(NeramError) in
        let secret = try await account.sendCode(to: address)
        sent = Sent(email: address, deviceSecret: secret)
        code = ""
      }
    }
  }

  private func resend() async {
    guard let sent else { return }
    await work { () async throws(NeramError) in
      let secret = try await account.sendCode(to: sent.email)
      self.sent = Sent(email: sent.email, deviceSecret: secret)
      code = ""
    }
  }

  private func reset() {
    sent = nil
    code = ""
    error = nil
    focus = .email
  }

  private func work(_ body: () async throws(NeramError) -> Void) async {
    isWorking = true
    error = nil
    defer { isWorking = false }
    do {
      try await body()
    } catch {
      self.error = error.localizedDescription
    }
  }
}

extension View {
  /// A rounded, filled text field, the size of a large button.
  fileprivate func fieldBackground() -> some View {
    textFieldStyle(.plain)
      .padding(.horizontal, 18)
      .frame(minHeight: 50)
      .background(.fill.tertiary, in: .capsule)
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
        if let list = workspaces.value {
          if !list.isEmpty {
            Section("Workspaces") {
              ForEach(list) { workspace in
                Button(workspace.name) { account.useWorkspace(workspace.organizationId) }
                  .foregroundStyle(.primary)
              }
            }
          }
        } else if let error = workspaces.error {
          Text(error.localizedDescription).foregroundStyle(.secondary)
        } else {
          ProgressView().frame(maxWidth: .infinity)
        }
        Section("New Workspace") {
          TextField("Name", text: $name)
            .onChange(of: name) { _, value in
              if value.count > 80 { name = String(value.prefix(80)) }
            }
            .onSubmit { Task { await create() } }
          Button(action.isRunning ? "Creating…" : "Create Workspace") {
            Task { await create() }
          }
          .disabled(trimmed.isEmpty || action.isRunning)
        }
      }
      .formStyle(.grouped)
      .navigationTitle("Workspaces")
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
    .actionAlert(action, title: "Couldn't Create Workspace")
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
