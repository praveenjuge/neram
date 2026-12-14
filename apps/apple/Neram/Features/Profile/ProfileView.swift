import NeramKit
import SwiftUI

/// The signed-in account, laid out like Settings: who you are, the current
/// workspace and its people, then help and legal links. Signing out and
/// deleting the account sit in the options menu.
struct ProfileView: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @State private var me = LiveQuery(Queries.me)
  @State private var workspace = LiveQuery(Queries.currentOrganization)
  @State private var members = Members()
  @State private var inviting = false
  @State private var confirmingDelete = false
  @State private var action = Action()

  private var email: String { (me.value ?? nil)?.email ?? "" }
  private var current: CurrentOrganization? { workspace.value ?? nil }

  var body: some View {
    List {
      Section {
        VStack(spacing: 10) {
          UserAvatar(name: email.isEmpty ? "?" : email, size: 84)
          Text(email)
            .font(.title3.weight(.semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
      }

      if let current {
        Section("Workspace") {
          HStack(spacing: 12) {
            WorkspaceAvatar(name: current.organization.name, size: 30)
            Text(current.organization.name).lineLimit(1)
            Spacer()
            Text(current.membership.role.label).foregroundStyle(.secondary)
          }
          NavigationLink(value: AppRoute.members) {
            LabeledContent {
              if !members.all.isEmpty { Text("\(members.all.count)") }
            } label: {
              Label("Members", image: .vadivam("users"))
            }
          }
          if current.isAdmin {
            Button {
              inviting = true
            } label: {
              Label("Invite People", image: .vadivam("user-plus"))
            }
            .disabled(!session.isConnected)
          }
        }
      }

      Section {
        NavigationLink(value: AppRoute.activity) {
          Label("Activity", image: .vadivam("activity"))
        }
        NavigationLink(value: AppRoute.archived) {
          Label("Archived Projects", image: .vadivam("archive"))
        }
      }

      Section {
        ExternalLink("Help", icon: "book-open", url: Self.site.appending(path: "docs"))
        ExternalLink(
          "Contact Support", icon: "mail", url: URL(string: "mailto:hello@praveenjuge.com")!)
        ExternalLink(
          "Privacy Policy", icon: "shield", url: Self.site.appending(path: "docs/privacy"))
        ExternalLink(
          "Terms of Service", icon: "lock", url: Self.site.appending(path: "docs/terms"))
        ExternalLink(
          "Source Code", icon: "code", url: URL(string: "https://github.com/praveenjuge/neram")!)
      } header: {
        Text("Support")
      } footer: {
        Text("Neram \(Self.version)")
          .frame(maxWidth: .infinity)
          .padding(.top, 24)
      }
    }
    .navigationTitle("Profile")
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Menu("Options", image: .vadivam("ellipsis")) {
          Button("Sign Out", image: .vadivam("log-out")) {
            Task { await account.signOut() }
          }
          Button("Delete Account…", image: .vadivam("trash"), role: .destructive) {
            confirmingDelete = true
          }
        }
      }
    }
    .sheet(isPresented: $inviting) { InviteView() }
    .confirmationDialog(
      "Delete your account?", isPresented: $confirmingDelete, titleVisibility: .visible
    ) {
      Button("Delete Account", role: .destructive) { Task { await deleteAccount() } }
    } message: {
      Text(Self.deleteMessage)
    }
    .actionAlert(action, title: "Couldn't delete your account")
    .task { await me.run(on: session.client) }
    .task { await workspace.run(on: session.client) }
    .task { await members.run(on: session.client) }
  }

  private static let site = URL(string: "https://neram.praveenjuge.com")!

  private static var version: String {
    Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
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

/// A Settings-style row that opens a web page or email.
private struct ExternalLink: View {
  let title: String
  let icon: String
  let url: URL

  init(_ title: String, icon: String, url: URL) {
    self.title = title
    self.icon = icon
    self.url = url
  }

  var body: some View {
    Link(destination: url) {
      Label {
        Text(title)
      } icon: {
        Image(.vadivam(icon)).foregroundStyle(.tint)
      }
    }
    .foregroundStyle(.primary)
  }
}

/// Everyone in the workspace, admins first.
struct MembersView: View {
  @Environment(Account.self) private var account
  @Environment(AppSession.self) private var session
  @State private var members = Members()

  private var sorted: [Member] {
    members.all.sorted {
      ($0.role == .admin ? 0 : 1, $0.displayName.lowercased())
        < ($1.role == .admin ? 0 : 1, $1.displayName.lowercased())
    }
  }

  var body: some View {
    List(sorted) { member in
      HStack(spacing: 12) {
        UserAvatar(name: member.displayName, size: 36)
        VStack(alignment: .leading, spacing: 2) {
          Text(
            member.userId == account.userKey ? "\(member.displayName) (You)" : member.displayName
          )
          .lineLimit(1)
          if let email = member.email, email != member.displayName {
            Text(email)
              .font(.subheadline)
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
        }
        Spacer()
        Text(member.role.label)
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
    }
    .overlay {
      if members.query.status == .exhausted && members.all.isEmpty {
        ContentUnavailableView {
          Label("No Members", largeVadivam: "users")
        }
      }
    }
    .navigationTitle("Members")
    .task { await members.run(on: session.client) }
  }
}

extension OrganizationRole {
  var label: String {
    switch self {
    case .admin: "Admin"
    case .member: "Member"
    }
  }
}
