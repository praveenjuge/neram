import NeramKit
import SwiftUI

extension TaskStatus {
  /// The Vadivam icon for this status, matching the web board.
  var iconName: String {
    switch self {
    case .todo: "circle"
    case .inProgress: "circle-dot"
    case .done: "circle-check"
    }
  }

  var icon: ImageResource { self == .done ? .vadivamSolid(iconName) : .vadivam(iconName) }
}

/// One task line: status, title, due date, project (on cross-project lists),
/// subtask and comment counts, and the assignee. Mirrors the web's TaskItem.
struct TaskRow: View {
  let task: TaskItem
  var showsProject = false

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      VadivamIcon(task.status.iconName, solid: task.status == .done, size: 18)
        .foregroundStyle(task.status == .done ? Color.accentColor : .secondary)
        .accessibilityLabel(task.status.label)
      VStack(alignment: .leading, spacing: 4) {
        Text(task.title)
          .strikethrough(task.status == .done, color: .secondary)
        meta
      }
      Spacer(minLength: 0)
      if let name = task.assigneeName {
        UserAvatar(name: name)
          .accessibilityLabel("Assigned to \(name)")
      }
    }
  }

  @ViewBuilder private var meta: some View {
    let hasMeta =
      task.dueDate != nil || showsProject || task.totalSubtasks > 0 || task.activeCommentCount > 0
    if hasMeta {
      HStack(spacing: 10) {
        if let due = task.dueDate {
          Label(DueDate.display(due), vadivam: "calendar", size: 13, relativeTo: .caption)
        }
        if showsProject, let project = task.projectName {
          Label {
            Text(project)
          } icon: {
            VadivamIcon(
              ProjectStyle.icon(task.projectIcon).iconName, size: 13, relativeTo: .caption)
              .foregroundStyle(Color(ProjectStyle.color(task.projectColor)))
          }
        }
        if task.totalSubtasks > 0 {
          Label(
            "\(Int(task.completedSubtasks))/\(Int(task.totalSubtasks))",
            vadivam: "list-checks", size: 13, relativeTo: .caption)
        }
        if task.activeCommentCount > 0 {
          Label(
            "\(Int(task.activeCommentCount))", vadivam: "message-square", size: 13,
            relativeTo: .caption)
        }
      }
      .font(.caption)
      .foregroundStyle(.secondary)
      .labelStyle(.titleAndIcon)
    }
  }
}
