import NeramKit
import SwiftUI

/// Tasks across every project, filtered like the web's Tasks page.
struct MyTasksView: View {
  enum Scope: String, CaseIterable, Identifiable {
    case all = "All"
    case mine = "Assigned to Me"
    case unassigned = "Unassigned"
    var id: String { rawValue }
  }

  enum DueFilter: String, CaseIterable, Identifiable {
    case overdue = "Overdue"
    case dueSoon = "Due Soon"
    case noDueDate = "No Due Date"
    var id: String { rawValue }
  }

  @Environment(AppSession.self) private var session
  @State private var scope: Scope = .all
  @State private var due: Set<DueFilter> = []
  @State private var moves = TaskMoves()
  @State private var creating = false

  var body: some View {
    ScopedTasks(assignedToMe: scope == .mine) { tasks in
      let shown = filter(moves.apply(tasks))
      TaskBoard(
        tasks: shown, moves: moves, showsProject: true,
        emptyText: "No Tasks"
      ) {
        EmptyView()
      }
      .onChange(of: tasks) { _, value in moves.reconcile(value) }
    }
    .id(scope == .mine)
    .navigationTitle("Tasks")
    .toolbar {
      WorkspaceToolbar()
      ToolbarItem(placement: .primaryAction) { filterMenu }
      ToolbarItem(placement: .primaryAction) {
        Button("New Task", image: .vadivam("plus")) { creating = true }
          .disabled(!session.isConnected)
      }
    }
    .sheet(isPresented: $creating) { NewTaskView() }
    .incompleteSubtasksDialog(moves, client: session.client)
  }

  private var isFiltered: Bool { scope != .all || !due.isEmpty }

  private var filterMenu: some View {
    Menu {
      Picker("Assignee", selection: $scope) {
        ForEach(Scope.allCases) { Text($0.rawValue).tag($0) }
      }
      .pickerStyle(.inline)
      Section("Due") {
        ForEach(DueFilter.allCases) { filter in
          Toggle(
            filter.rawValue,
            isOn: Binding(
              get: { due.contains(filter) },
              set: { if $0 { due.insert(filter) } else { due.remove(filter) } }))
        }
      }
      if isFiltered {
        Button("Clear Filters") {
          due = []
          scope = .all
        }
      }
    } label: {
      Label("Filter", image: isFiltered ? .vadivamSolid("funnel") : .vadivam("funnel"))
    }
    .menuActionDismissBehavior(.disabled)
  }

  /// Due chips combine with OR; Overdue and Due soon skip done tasks.
  private func filter(_ tasks: [TaskItem]) -> [TaskItem] {
    let scoped = scope == .unassigned ? tasks.filter { $0.assigneeSubject == nil } : tasks
    guard !due.isEmpty else { return scoped }
    let today = Calendar.current.startOfDay(for: .now)
    let soon = Calendar.current.date(byAdding: .day, value: 7, to: today)!
    return scoped.filter { task in
      let date = DueDate.date(from: task.dueDate)
      let open = task.status != .done
      return (due.contains(.overdue) && open && date.map { $0 < today } == true)
        || (due.contains(.dueSoon) && open && date.map { $0 >= today && $0 <= soon } == true)
        || (due.contains(.noDueDate) && date == nil)
    }
  }
}

/// `tasks:listAll` for one scope, kept live while shown.
private struct ScopedTasks<Content: View>: View {
  @Environment(AppSession.self) private var session
  @State private var tasks: LiveQuery<[TaskItem]>
  let content: ([TaskItem]) -> Content

  init(assignedToMe: Bool, @ViewBuilder content: @escaping ([TaskItem]) -> Content) {
    _tasks = State(initialValue: LiveQuery(Queries.allTasks(assignedToMe: assignedToMe)))
    self.content = content
  }

  var body: some View {
    LiveContent(live: tasks, content: content)
      .task { await tasks.run(on: session.client) }
  }
}
