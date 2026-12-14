import NeramKit
import SwiftUI

/// Tab bar on iPhone; sidebar on iPad and Mac. Universal Links pick the tab
/// and push the page, the same places the web URL points to.
struct MainView: View {
  enum Section: Hashable { case home, tasks, sprint, profile }

  @Environment(AppSession.self) private var session
  @Environment(DeepLinkRouter.self) private var links
  @State private var selection: Section = .tasks
  @State private var paths: [Section: [AppRoute]] = [:]

  var body: some View {
    TabView(selection: $selection) {
      Tab("Tasks", image: "vadivam-list-todo", value: Section.tasks) {
        NavigationStack(path: path(.tasks)) { MyTasksView().appDestinations() }
      }
      Tab("Sprint", image: "vadivam-iteration-ccw", value: Section.sprint) {
        NavigationStack(path: path(.sprint)) { SprintView().appDestinations() }
      }
      Tab("Projects", image: "vadivam-folder", value: Section.home) {
        HomeView(path: path(.home))
      }
      Tab("Profile", image: "vadivam-circle-user", value: Section.profile) {
        NavigationStack(path: path(.profile)) { ProfileView().appDestinations() }
      }
    }
    .tabViewStyle(.sidebarAdaptable)
    .safeAreaInset(edge: .top, spacing: 0) {
      if !session.isConnected {
        Label(
          "Offline", vadivam: "wifi-off", size: 15,
          relativeTo: .footnote
        )
        .font(.footnote)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 6)
        .background(.bar)
      }
    }
    .onChange(of: LinkTarget(link: links.pending, slugs: links.slugs), initial: true) {
      if let link = links.take(forWorkspace: session.activeWorkspaceId) { show(link) }
    }
  }

  private func path(_ section: Section) -> Binding<[AppRoute]> {
    Binding(get: { paths[section] ?? [] }, set: { paths[section] = $0 })
  }

  private func show(_ link: DeepLink) {
    switch link.destination {
    case .dashboard:
      open(.home, [])
    case .project(let project, let task, let comment):
      open(.home, [.project(project)] + (task.map { [.task($0, comment: comment)] } ?? []))
    case .tasks(let task):
      open(.tasks, task.map { [.task($0)] } ?? [])
    case .sprints:
      open(.sprint, [])
    case .activity:
      open(.profile, [.activity])
    case .archived:
      open(.home, [.archived])
    }
  }

  private func open(_ section: Section, _ routes: [AppRoute]) {
    selection = section
    paths[section] = routes
  }
}

private struct LinkTarget: Equatable {
  var link: DeepLink?
  var slugs: [String: String]
}
