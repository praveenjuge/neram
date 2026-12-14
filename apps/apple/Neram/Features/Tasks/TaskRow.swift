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
          .lineLimit(1)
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
      HStack(spacing: 12) {
        if let due = task.dueDate {
          MetaItem(icon: "calendar", text: Self.shortDate(due))
            .foregroundStyle(isOverdue ? Color.red : .secondary)
        }
        if showsProject, let project = task.projectName {
          MetaItem(icon: ProjectStyle.icon(task.projectIcon).iconName, text: project)
            .lineLimit(1)
        }
        if task.totalSubtasks > 0 {
          MetaItem(
            icon: "list-checks",
            text: "\(Int(task.completedSubtasks))/\(Int(task.totalSubtasks))")
        }
        if task.activeCommentCount > 0 {
          MetaItem(icon: "message-square", text: "\(Int(task.activeCommentCount))")
        }
      }
      .font(.caption)
      .foregroundStyle(.secondary)
      .lineLimit(1)
    }
  }

  private var isOverdue: Bool {
    guard task.status != .done, let date = DueDate.date(from: task.dueDate) else { return false }
    return date < Calendar.current.startOfDay(for: .now)
  }

  /// "14 Dec", with the year only when it isn't this year.
  static func shortDate(_ value: String) -> String {
    guard let date = DueDate.date(from: value) else { return value }
    let sameYear = Calendar.current.isDate(date, equalTo: .now, toGranularity: .year)
    return sameYear
      ? date.formatted(.dateTime.day().month(.abbreviated))
      : date.formatted(.dateTime.day().month(.abbreviated).year())
  }
}

/// A small icon and its text, set close together.
private struct MetaItem: View {
  let icon: String
  let text: String

  var body: some View {
    HStack(spacing: 3) {
      VadivamIcon(icon, size: 12, relativeTo: .caption)
      Text(text)
    }
  }
}
