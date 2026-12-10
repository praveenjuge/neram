import NeramKit
import SwiftUI

/// Workspace history, newest first. Rows about a task open it.
struct ActivityView: View {
  @Environment(AppSession.self) private var session
  @Environment(Account.self) private var account
  @State private var feed = PagedQuery(pageSize: 30) { Queries.activity($0) }

  /// Rows grouped under Today, Yesterday, then the date, newest first.
  private var days: [ActivityDay] {
    let calendar = Calendar.current
    var groups: [ActivityDay] = []
    for item in feed.items {
      let day = calendar.startOfDay(for: item.createdDate)
      if groups.last?.day == day {
        groups[groups.count - 1].items.append(item)
      } else {
        groups.append(
          ActivityDay(day: day, label: Self.label(for: day, calendar: calendar), items: [item]))
      }
    }
    return groups
  }

  private static func label(for day: Date, calendar: Calendar) -> String {
    if calendar.isDateInToday(day) { return "Today" }
    if calendar.isDateInYesterday(day) { return "Yesterday" }
    let sameYear = calendar.isDate(day, equalTo: .now, toGranularity: .year)
    return day.formatted(
      sameYear ? .dateTime.month(.abbreviated).day() : .dateTime.month(.abbreviated).day().year())
  }

  var body: some View {
    Group {
      if let error = feed.error, feed.items.isEmpty {
        ContentUnavailableView {
          Label("Couldn't load activity", largeVadivam: "triangle-exclamation-point")
        } description: {
          Text(error.localizedDescription)
        }
      } else if feed.status == .loadingFirstPage {
        ProgressView()
      } else if feed.items.isEmpty {
        ContentUnavailableView {
          Label("No activity yet", largeVadivam: "activity")
        } description: {
          Text("Actions across this workspace will show up here.")
        }
      } else {
        List {
          ForEach(days) { group in
            Section(group.label) {
              ForEach(group.items) { item in
                let isMine = item.actorUserId == account.userKey
                if let taskId = item.taskId, item.projectId != nil {
                  NavigationLink(value: AppRoute.task(taskId, comment: item.commentId)) {
                    ActivityRow(item: item, isMine: isMine)
                  }
                } else {
                  ActivityRow(item: item, isMine: isMine)
                }
              }
            }
          }
          PageFooter(query: feed)
        }
      }
    }
    .navigationTitle("Activity")
    .toolbar { AccountToolbar() }
    .task { await feed.run(on: session.client) }
  }
}

private struct ActivityDay: Identifiable {
  let day: Date
  let label: String
  var items: [ActivityItem]
  var id: Date { day }
}

private struct ActivityRow: View {
  let item: ActivityItem
  let isMine: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      Text("\(Text(isMine ? "You" : item.actorName).fontWeight(.medium)) \(item.action)")
      if let excerpt = item.commentExcerpt {
        Text("“\(excerpt)”")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
      Text("\(context) · \(item.createdDate.formatted(date: .omitted, time: .shortened))")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
  }

  private var context: String {
    if let project = item.projectName { return project }
    if let number = item.sprintNumber { return "Sprint \(Int(number))" }
    return "Workspace"
  }
}
