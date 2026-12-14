import NeramKit
import SwiftUI

enum AppRoute: Hashable {
  case project(DocumentID)
  case task(DocumentID, comment: DocumentID? = nil)
  case archived
  case activity
  case members
}

extension View {
  func appDestinations() -> some View {
    navigationDestination(for: AppRoute.self) { route in
      switch route {
      case .project(let id): ProjectView(projectId: id)
      case .task(let id, let comment): TaskView(taskId: id, commentId: comment)
      case .archived: ArchivedProjectsView()
      case .activity: ActivityView()
      case .members: MembersView()
      }
    }
  }
}
