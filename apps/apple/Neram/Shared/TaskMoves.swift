import NeramKit
import Observation
import SwiftUI

/// Moves tasks between statuses and positions. Keeps the move visible until
/// the live query confirms it (the native SDK has no optimistic updates) and
/// asks before marking a task Done while it has open subtasks.
@MainActor
@Observable
final class TaskMoves {
  struct Pending {
    let id = UUID()
    var status: TaskStatus
    var position: Double?
  }

  struct IncompleteMove: Identifiable {
    let task: TaskItem
    let position: Double?
    let unfinished: Int
    var id: DocumentID { task.id }
  }

  static let confirmationWait: Duration = .seconds(5)

  private(set) var pending: [DocumentID: Pending] = [:]
  var incomplete: IncompleteMove?
  let action = Action()

  func apply(_ tasks: [TaskItem]) -> [TaskItem] {
    tasks.map { task in
      guard let move = pending[task.id] else { return task }
      var moved = task
      moved.status = move.status
      if let position = move.position { moved.position = position }
      return moved
    }
  }

  func reconcile(_ tasks: [TaskItem]) {
    for task in tasks {
      guard let move = pending[task.id], task.status == move.status,
        move.position == nil || task.position == move.position
      else { continue }
      pending[task.id] = nil
    }
  }

  func move(
    _ task: TaskItem, to status: TaskStatus, position: Double? = nil, confirmed: Bool = false,
    on client: NeramClient
  ) async {
    let move = Pending(status: status, position: position)
    pending[task.id] = move
    do {
      try await client.run(
        Calls.moveTask(
          task.id, to: status, position: position, confirmIncompleteSubtasks: confirmed))
    } catch {
      pending[task.id] = nil
      if case .server(let payload) = error, payload.code == "INCOMPLETE_SUBTASKS" {
        incomplete = IncompleteMove(
          task: task, position: position, unfinished: Int(payload.unfinishedCount ?? 0))
      } else {
        action.error = error
      }
      return
    }
    try? await Task.sleep(for: Self.confirmationWait)
    if pending[task.id]?.id == move.id { pending[task.id] = nil }
  }
}

extension View {
  func incompleteSubtasksDialog(_ moves: TaskMoves, client: NeramClient) -> some View {
    confirmationDialog(
      moves.incomplete.map {
        "\($0.unfinished) Subtask\($0.unfinished == 1 ? "" : "s") Still Open"
      } ?? "",
      isPresented: Binding(
        get: { moves.incomplete != nil }, set: { if !$0 { moves.incomplete = nil } }),
      titleVisibility: .visible,
      presenting: moves.incomplete
    ) { move in
      Button("Move Anyway") {
        Task {
          await moves.move(
            move.task, to: .done, position: move.position, confirmed: true, on: client)
        }
      }
    }
    .actionAlert(moves.action, title: "Couldn't Move Task")
  }
}
