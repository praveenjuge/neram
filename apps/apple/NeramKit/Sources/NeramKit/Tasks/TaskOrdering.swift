import Foundation

public enum TaskOrdering {
  public static func position(
    in destination: [TaskItem], insertingAt insertIndex: Int, moving movingId: DocumentID,
    now: Date = .now
  ) -> Double {
    let list = destination.filter { $0.id != movingId }
    let adjusted = destination.prefix(max(0, insertIndex)).filter { $0.id != movingId }.count
    let before = adjusted > 0 ? list[adjusted - 1] : nil
    let after = adjusted < list.count ? list[adjusted] : nil
    switch (before, after) {
    case (nil, nil): return now.timeIntervalSince1970 * 1000
    case (nil, let after?): return after.position - 1
    case (let before?, nil): return before.position + 1
    case (let before?, let after?): return (before.position + after.position) / 2
    }
  }

  public static func position(
    inMixed column: [TaskItem], insertingAt insertIndex: Int, moving task: TaskItem,
    now: Date = .now
  ) -> Double {
    let sameProject = column.filter { $0.projectId == task.projectId }
    let index = column.prefix(max(0, insertIndex)).filter { $0.projectId == task.projectId }.count
    return position(in: sameProject, insertingAt: index, moving: task.id, now: now)
  }

  public static func column(_ tasks: [TaskItem], status: TaskStatus) -> [TaskItem] {
    tasks.filter { $0.status == status }.sorted { $0.position < $1.position }
  }
}

public enum DueDate {
  private static let calendar = Calendar(identifier: .gregorian)

  public static func date(from value: String?) -> Date? {
    guard let value else { return nil }
    let parts = value.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    var components = DateComponents()
    components.year = parts[0]
    components.month = parts[1]
    components.day = parts[2]
    var local = calendar
    local.timeZone = .current
    return local.date(from: components)
  }

  public static func string(from date: Date) -> String {
    var local = calendar
    local.timeZone = .current
    let parts = local.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  public static func display(_ value: String?) -> String {
    guard let value else { return "" }
    guard let date = date(from: value) else { return value }
    return date.formatted(.dateTime.month(.abbreviated).day().year())
  }
}

public func initials(_ name: String) -> String {
  let parts = name.split(whereSeparator: \.isWhitespace)
  guard let first = parts.first else { return "?" }
  if parts.count == 1 { return String(first.prefix(2)).uppercased() }
  return (String(first.prefix(1)) + String(parts.last!.prefix(1))).uppercased()
}
