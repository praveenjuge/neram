import NeramKit
import SwiftUI

struct TaskView: View {
  let taskId: DocumentID
  var commentId: DocumentID?

  @Environment(AppSession.self) private var session
  @Environment(Account.self) private var account
  @Environment(\.dismiss) private var dismiss
  @State private var task: LiveQuery<TaskItem?>
  @State private var projects = LiveQuery(Queries.projectNames)
  @State private var members = Members()
  @State private var moves = TaskMoves()
  @State private var comments: TaskComments
  @State private var action = Action()
  @State private var edits: [Field: FieldEdit] = [:]
  @State private var confirmingDelete = false
  @FocusState private var focus: Field?

  private enum Field: String { case title, description }

  init(taskId: DocumentID, commentId: DocumentID? = nil) {
    self.taskId = taskId
    self.commentId = commentId
    _comments = State(initialValue: TaskComments(taskId: taskId, targetId: commentId))
    _task = State(initialValue: LiveQuery(Queries.task(taskId)))
  }

  var body: some View {
    LiveContent(live: task) { value in
      if let current = value.flatMap({ moves.apply([$0]).first }) {
        form(current)
      } else {
        ContentUnavailableView {
          Label("Task Unavailable", largeVadivam: "square-dashed")
        }
      }
    }
    .navigationTitle("Task")
    #if os(iOS)
      .navigationBarTitleDisplayMode(.inline)
    #endif
    .incompleteSubtasksDialog(moves, client: session.client)
    .actionAlert(action)
    .onChange(of: task.value) { _, value in
      let current = value.flatMap { $0 }
      moves.reconcile(current.map { [$0] } ?? [])
      if let current { settleSaved(current) }
    }
    .onChange(of: focus) { previous, _ in
      if let previous { commit(previous) }
    }
    .task { await task.run(on: session.client) }
    .task { await projects.run(on: session.client) }
    .task { await members.run(on: session.client) }
    .task { await comments.run(on: session.client) }
    .sheet(item: Binding(get: { comments.sheet }, set: { comments.sheet = $0 })) { sheet in
      CommentEditor(sheet: sheet, members: members.all)
    }
    .actionAlert(comments.action)
  }

  private func form(_ task: TaskItem) -> some View {
    ScrollViewReader { proxy in
      fields(task)
        .task(id: comments.linked?.isLoaded == true) {
          // List estimates the height of rows it hasn't drawn, so the first
          // jump can land short; a second pass, once the rows on the way are
          // measured, settles on the linked comment.
          guard comments.linked?.isLoaded == true, let commentId else { return }
          for delay in [100, 500] {
            try? await Task.sleep(for: .milliseconds(delay))
            withAnimation { proxy.scrollTo(commentId, anchor: .center) }
          }
        }
    }
  }

  private func fields(_ task: TaskItem) -> some View {
    Form {
      ForEach([Field.title, .description], id: \.self) { field in
        if let conflict = edits[field]?.conflict {
          Section {
            Label(
              "The \(field.rawValue) changed elsewhere.", vadivam: "triangle-exclamation-point")
            HStack {
              Button("Use Latest") { edits[field]?.conflict = nil }
              Spacer()
              Button("Keep Mine") { Task { await keepMine(conflict, in: field) } }
                .buttonStyle(.borderedProminent)
            }
          }
        }
      }
      Section {
        TaskTitleField(text: titleBinding(task))
          .focused($focus, equals: .title)
          .onSubmit { focus = nil }
        TaskDescriptionField(text: descriptionBinding(task))
          .focused($focus, equals: .description)
      }
      Section {
        ProjectPicker(selection: projectBinding(task), projects: projects.value ?? [])
        Picker("Status", selection: statusBinding(task)) {
          ForEach(TaskStatus.allCases) { status in
            Text(status.label).tag(status)
          }
        }
        AssigneePicker(
          selection: assigneeBinding(task), members: members.all, currentUserId: account.userKey)
        DueDateField(date: dueDateBinding(task))
      }
      SubtasksSection(taskId: task.id)
      CommentsSection(comments: comments, members: members.all)
    }
    .formStyle(.grouped)
    .disabled(!session.isConnected)
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Menu("More", image: .vadivam("ellipsis")) {
          Button("Delete Task…", image: .vadivam("trash"), role: .destructive) {
            confirmingDelete = true
          }
        }
      }
      #if os(iOS)
        ToolbarItemGroup(placement: .keyboard) {
          Spacer()
          Button("Done") { focus = nil }
        }
      #endif
    }
    .confirmationDialog(
      "Delete Task?", isPresented: $confirmingDelete, titleVisibility: .visible
    ) {
      Button("Delete Task", role: .destructive) { Task { await delete(task) } }
    } message: {
      let subtasks = Int(task.totalSubtasks)
      let comments = Int(task.activeCommentCount)
      if subtasks + comments > 0 {
        Text(
          "Its \(subtasks) subtask\(subtasks == 1 ? "" : "s") and \(comments) comment\(comments == 1 ? "" : "s") go too."
        )
      }
    }
  }

  private func titleBinding(_ task: TaskItem) -> Binding<String> {
    Binding {
      edits[.title]?.draft ?? known(.title, task)
    } set: { value in
      edits[.title, default: FieldEdit()].edit(
        value.replacingOccurrences(of: "\n", with: " ").prefix(utf16Limit: 120),
        startingFrom: known(.title, task))
    }
  }

  private func descriptionBinding(_ task: TaskItem) -> Binding<String> {
    Binding {
      edits[.description]?.draft ?? known(.description, task)
    } set: { value in
      edits[.description, default: FieldEdit()].edit(
        value.prefix(utf16Limit: 2000), startingFrom: known(.description, task))
    }
  }

  private func statusBinding(_ task: TaskItem) -> Binding<TaskStatus> {
    Binding {
      task.status
    } set: { status in
      Task { await moves.move(task, to: status, on: session.client) }
    }
  }

  private func projectBinding(_ task: TaskItem) -> Binding<DocumentID?> {
    Binding {
      task.projectId
    } set: { projectId in
      guard let projectId, projectId != task.projectId else { return }
      run(Calls.changeTaskProject(task.id, to: projectId))
    }
  }

  private func dueDateBinding(_ task: TaskItem) -> Binding<Date?> {
    Binding {
      DueDate.date(from: task.dueDate)
    } set: { date in
      run(Calls.updateTask(task.id, dueDate: date.map(DueDate.string(from:)) ?? ""))
    }
  }

  private func assigneeBinding(_ task: TaskItem) -> Binding<String> {
    Binding {
      task.assigneeSubject ?? ""
    } set: { subject in
      run(Calls.updateTask(task.id, assigneeSubject: subject))
    }
  }

  private func live(_ field: Field, _ task: TaskItem) -> String {
    field == .title ? task.title : task.description ?? ""
  }

  private func known(_ field: Field, _ task: TaskItem) -> String {
    let live = live(field, task)
    return edits[field]?.known(live: live) ?? live
  }

  private func draft(_ field: Field) -> String {
    (edits[field]?.draft ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func commit(_ field: Field) {
    guard let base = edits[field]?.base else { return }
    let value = draft(field)
    if field == .title, value.isEmpty { edits[field]?.draft = base }
    guard value != base, !(field == .title && value.isEmpty) else {
      if edits[field]?.isSaving == false { edits[field]?.stopEditing() }
      return
    }
    edits[field]?.base = value
    Task { await save(field, value: value, expected: base) }
  }

  private func save(_ field: Field, value: String, expected: String) async {
    let call =
      field == .title
      ? Calls.updateTask(taskId, title: value, expectedTitle: expected)
      : Calls.updateTask(
        taskId, description: value, expectedDescription: .some(expected.isEmpty ? nil : expected))
    edits[field, default: FieldEdit()].beginSave()
    var keepsDraft = false
    do {
      try await session.client.run(call)
      edits[field]?.remember(saved: value)
      edits[field]?.conflict = nil
    } catch {
      if case .server(let payload) = error, payload.code == "EDIT_CONFLICT" {
        edits[field]?.conflict = FieldEdit.Conflict(mine: value, latest: payload.latestValue)
      } else {
        if edits[field]?.base == value { edits[field]?.base = expected }
        keepsDraft = true
        action.error = error
      }
    }
    edits[field]?.endSave()
    if !keepsDraft, edits[field]?.isSaving == false, edits[field]?.base == value,
      draft(field) == value
    {
      edits[field]?.stopEditing()
    }
  }

  private func settleSaved(_ task: TaskItem) {
    for field in edits.keys {
      edits[field]?.settle(live: live(field, task))
    }
  }

  private func keepMine(_ conflict: FieldEdit.Conflict, in field: Field) async {
    await save(field, value: conflict.mine, expected: conflict.latest ?? "")
  }

  private func run(_ call: Call<NoResult>) {
    Task {
      await action.run { () async throws(NeramError) in
        try await session.client.run(call)
      }
    }
  }

  private func delete(_ task: TaskItem) async {
    let finished = await action.run { () async throws(NeramError) in
      _ = try await session.client.run(Calls.removeTask(task.id, confirmCascade: true))
    }
    if finished { dismiss() }
  }
}
