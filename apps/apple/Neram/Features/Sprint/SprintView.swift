import NeramKit
import SwiftUI

/// The optional Sprint: one shared focus list across projects.
struct SprintView: View {
  @Environment(AppSession.self) private var session
  @State private var current = LiveQuery(Queries.currentSprint)
  @State private var workspace = LiveQuery(Queries.currentOrganization)
  @State private var moves = TaskMoves()
  @State private var action = Action()
  @State private var sheet: Sheet?
  @State private var confirmingEnd = false

  enum Sheet: String, Identifiable {
    case start, backlog, history, duration, goal, newTask
    var id: String { rawValue }
  }

  private var defaultDuration: SprintDuration {
    workspace.value?.settings?.sprintDuration ?? .twoWeeks
  }

  private var isActive: Bool { (current.value ?? nil) != nil }

  var body: some View {
    LiveContent(live: current) { current in
      if let current {
        activeSprint(current)
      } else {
        ContentUnavailableView {
          Label("No Active Sprint", largeVadivam: "iteration-ccw")
        } actions: {
          Button("Start Sprint") { sheet = .start }
            .buttonStyle(.glassProminent)
            .disabled(!session.isConnected)
            .padding(.top, 8)
        }
        .background(Color(.systemGroupedBackground))
      }
    }
    .navigationTitle("Sprint")
    .toolbar {
      WorkspaceToolbar()
      ToolbarItem(placement: .primaryAction) {
        Menu("Sprint", image: .vadivam("ellipsis")) {
          Button("History", image: .vadivam("rotate-ccw-clock")) { sheet = .history }
          Button("Default Duration", image: .vadivam("calendar")) { sheet = .duration }
          if isActive {
            Divider()
            Button("End Sprint", image: .vadivamSolid("square"), role: .destructive) {
              confirmingEnd = true
            }
            .disabled(!session.isConnected)
          }
        }
      }
      if isActive {
        ToolbarItem(placement: .primaryAction) {
          Menu("Add", image: .vadivam("plus")) {
            Button("New Task", image: .vadivam("plus")) { sheet = .newTask }
            Button("Add from Backlog", image: .vadivam("list-plus")) { sheet = .backlog }
          }
          .disabled(!session.isConnected)
        }
      }
    }
    .confirmationDialog("End Sprint?", isPresented: $confirmingEnd, titleVisibility: .visible) {
      Button("End Sprint", role: .destructive) {
        Task {
          await action.run { () async throws(NeramError) in
            _ = try await session.client.run(Calls.endSprint)
          }
        }
      }
    } message: {
      let open = (current.value ?? nil)?.tasks.filter { $0.status != .done }.count ?? 0
      if open > 0 {
        Text("\(open) unfinished task\(open == 1 ? "" : "s") will go back to Backlog.")
      }
    }
    .sheet(item: $sheet) { sheet in
      switch sheet {
      case .start: StartSprintView(defaultDuration: defaultDuration)
      case .backlog: BacklogPickerView()
      case .history: SprintHistoryView(current: current.value ?? nil)
      case .duration: SprintDurationView(current: defaultDuration)
      case .goal: SprintGoalView(goal: current.value??.sprint.goal ?? "")
      case .newTask: NewTaskView()
      }
    }
    .incompleteSubtasksDialog(moves, client: session.client)
    .actionAlert(action)
    .onChange(of: current.value) { _, value in moves.reconcile(value??.tasks ?? []) }
    .task { await current.run(on: session.client) }
    .task { await workspace.run(on: session.client) }
  }

  private func activeSprint(_ current: CurrentSprint) -> some View {
    let open = moves.apply(current.tasks).filter { $0.status != .done }
    let done = current.tasks.count - current.tasks.filter { $0.status != .done }.count
    return TaskBoard(
      tasks: open, moves: moves, statuses: [.todo, .inProgress], showsProject: true,
      rowActions: { task in
        AnyView(
          Button("Return to Backlog", image: .vadivam("undo-2")) {
            Task {
              await action.run { () async throws(NeramError) in
                try await session.client.run(Calls.returnToBacklog([task.id]))
              }
            }
          })
      },
      emptyText: emptyText(current, open: open)
    ) {
      VStack(alignment: .leading, spacing: 10) {
        Text("\(current.sprint.dateRange) · \(current.sprint.remaining())")
          .font(.subheadline)
          .foregroundStyle(.secondary)
        if let goal = current.sprint.goal {
          Button(goal) { sheet = .goal }
            .font(.headline)
            .foregroundStyle(.primary)
            .buttonStyle(.plain)
        } else {
          Button("Add Goal") { sheet = .goal }
            .buttonStyle(.borderless)
        }
        ProgressView(value: Double(done), total: Double(max(current.tasks.count, 1))) {
          Text("\(done) of \(current.tasks.count) done").font(.caption)
        }
      }
    }
  }

  /// What an empty column says; matches the web when nothing is left open.
  private func emptyText(_ current: CurrentSprint, open: [TaskItem]) -> String {
    guard open.isEmpty else { return "No Tasks" }
    return current.tasks.isEmpty ? "No Tasks Yet" : "All Done"
  }
}
