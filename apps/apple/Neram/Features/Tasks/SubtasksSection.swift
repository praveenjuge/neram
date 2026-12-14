import NeramKit
import SwiftUI

struct SubtasksSection: View {
  let taskId: DocumentID

  @Environment(AppSession.self) private var session
  @State private var subtasks: LiveQuery<[Subtask]>
  @State private var newTitle = ""
  @State private var adding = false
  @State private var action = Action()

  static let titleLimit = 200

  init(taskId: DocumentID) {
    self.taskId = taskId
    _subtasks = State(initialValue: LiveQuery(Queries.subtasks(taskId: taskId)))
  }

  var body: some View {
    Section("Subtasks") {
      let rows = (subtasks.value ?? []).sorted { $0.position < $1.position }
      ForEach(rows) { subtask in
        SubtaskRow(subtask: subtask) { call in await run(call) }
          .swipeActions {
            Button("Delete", image: .vadivam("trash"), role: .destructive) {
              Task { await run(Calls.removeSubtask(subtask.id)) }
            }
          }
      }
      TextField("Add Subtask", text: $newTitle)
        .onChange(of: newTitle) { _, value in
          if value.utf16.count > Self.titleLimit {
            newTitle = value.prefix(utf16Limit: Self.titleLimit)
          }
        }
        .onSubmit(add)
        .submitLabel(.done)
    }
    .actionAlert(action)
    .task { await subtasks.run(on: session.client) }
  }

  private func add() {
    let title = newTitle.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty, !adding else { return }
    adding = true
    Task {
      if await run(Calls.createSubtask(taskId: taskId, title: title)),
        newTitle.trimmingCharacters(in: .whitespacesAndNewlines) == title
      {
        newTitle = ""
      }
      adding = false
    }
  }

  @discardableResult
  private func run<Value>(_ call: Call<Value>) async -> Bool {
    await action.run { () async throws(NeramError) in
      _ = try await session.client.run(call)
    }
  }
}

private struct SubtaskRow: View {
  let subtask: Subtask
  let run: (Call<NoResult>) async -> Bool

  @State private var edit = FieldEdit()
  @FocusState private var focused: Bool

  private var known: String { edit.known(live: subtask.title) }

  var body: some View {
    HStack {
      Button {
        Task { await run(Calls.setSubtaskCompleted(subtask.id, !subtask.completed)) }
      } label: {
        VadivamIcon(subtask.completed ? "circle-check" : "circle", solid: subtask.completed)
          .foregroundStyle(subtask.completed ? Color.accentColor : .secondary)
      }
      .buttonStyle(.borderless)
      .accessibilityLabel(subtask.completed ? "Mark Not Done" : "Mark Done")
      TextField(
        "Subtask",
        text: Binding(
          get: { edit.draft ?? known },
          set: { edit.draft = $0.prefix(utf16Limit: SubtasksSection.titleLimit) })
      )
      .strikethrough(subtask.completed, color: .secondary)
      .foregroundStyle(subtask.completed ? .secondary : .primary)
      .focused($focused)
      .onSubmit(commit)
      .onChange(of: focused) { _, isFocused in if !isFocused { commit() } }
      .onChange(of: subtask.title) { _, title in edit.settle(live: title) }
    }
  }

  private func commit() {
    guard let value = edit.draft?.trimmingCharacters(in: .whitespacesAndNewlines) else { return }
    if value.isEmpty {
      edit.draft = nil
      return
    }
    guard value != known else {
      if !edit.isSaving { edit.draft = nil }
      return
    }
    edit.remember(saved: value)
    edit.beginSave()
    Task {
      let renamed = await run(Calls.renameSubtask(subtask.id, title: value))
      edit.endSave()
      if renamed {
        if edit.draft?.trimmingCharacters(in: .whitespacesAndNewlines) == value { edit.draft = nil }
      } else {
        edit.forget(saved: value)
      }
    }
  }
}
