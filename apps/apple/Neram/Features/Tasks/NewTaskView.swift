import NeramKit
import SwiftUI

/// New task. Uses the same layout as an open task (`TaskView`): the title and
/// description, then Project, Assignee and Due Date in the same order, like
/// the web's shared task dialog. New tasks start in Todo.
struct NewTaskView: View {
  var projectId: DocumentID?

  @Environment(AppSession.self) private var session
  @Environment(Account.self) private var account
  @Environment(\.dismiss) private var dismiss
  @State private var projects = LiveQuery(Queries.projectNames)
  @State private var members = Members()
  @State private var selectedProject: DocumentID?
  @State private var title = ""
  @State private var description = ""
  @State private var dueDate: Date?
  @State private var assignee = ""
  @State private var action = Action()
  @FocusState private var titleFocused: Bool

  static let titleLimit = 120
  static let descriptionLimit = 2000

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TaskTitleField(text: $title, prompt: "Task title")
            .focused($titleFocused)
            .onChange(of: title) { _, value in
              // Return adds the task; the title never holds a line break.
              if value.contains("\n") {
                title = value.replacingOccurrences(of: "\n", with: "")
                if canCreate { Task { await create() } }
              } else if value.utf16.count > Self.titleLimit {
                title = value.prefix(utf16Limit: Self.titleLimit)
              }
            }
          TaskDescriptionField(text: $description)
            .onChange(of: description) { _, value in
              if value.utf16.count > Self.descriptionLimit {
                description = value.prefix(utf16Limit: Self.descriptionLimit)
              }
            }
        }
        Section {
          ProjectPicker(selection: $selectedProject, projects: projects.value ?? [])
          AssigneePicker(
            selection: $assignee, members: members.all, currentUserId: account.userKey)
          DueDateField(date: $dueDate)
        } footer: {
          Text("Starts in Todo.")
        }
      }
      .formStyle(.grouped)
      .navigationTitle("New Task")
      #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
      #endif
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Add") { Task { await create() } }
            .disabled(!canCreate)
        }
      }
      .actionAlert(action)
    }
    .task { await projects.run(on: session.client) }
    .task { await members.run(on: session.client) }
    .onAppear { titleFocused = true }
    .onChange(of: projects.value) { _, value in
      if selectedProject == nil { selectedProject = projectId ?? value?.first?.id }
    }
  }

  private var trimmedTitle: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }

  private var canCreate: Bool {
    !trimmedTitle.isEmpty && selectedProject != nil && !action.isRunning && session.isConnected
  }

  private func create() async {
    guard let selectedProject else { return }
    let details = description.trimmingCharacters(in: .whitespacesAndNewlines)
    let finished = await action.run { () async throws(NeramError) in
      try await session.client.run(
        Calls.createTask(
          projectId: selectedProject, title: trimmedTitle,
          description: details.isEmpty ? nil : details,
          dueDate: dueDate.map(DueDate.string(from:)),
          assigneeSubject: assignee.isEmpty ? nil : assignee))
    }
    if finished { dismiss() }
  }
}

/// The task's title, large and plain. Shared by creating and viewing a task.
struct TaskTitleField: View {
  @Binding var text: String
  var prompt = "Title"

  var body: some View {
    TextField(prompt, text: $text, axis: .vertical)
      .font(.title3.weight(.semibold))
  }
}

/// The task's description, growing with its text. Shared by creating and
/// viewing a task.
struct TaskDescriptionField: View {
  @Binding var text: String

  var body: some View {
    TextField("Add a description", text: $text, axis: .vertical)
      .lineLimit(2...12)
  }
}

/// Every project, each with its own icon and color.
struct ProjectPicker: View {
  @Binding var selection: DocumentID?
  let projects: [ProjectName]

  var body: some View {
    Picker("Project", selection: $selection) {
      ForEach(projects) { project in
        Label {
          Text(project.name)
        } icon: {
          Image(.vadivam(ProjectStyle.icon(project.icon).iconName))
        }
        .tag(Optional(project.id))
      }
    }
  }
}

/// A due date that can be added, changed, or removed.
struct DueDateField: View {
  @Binding var date: Date?

  var body: some View {
    if let current = date {
      HStack {
        DatePicker(
          "Due Date", selection: Binding(get: { current }, set: { date = $0 }),
          displayedComponents: .date)
        Button("Remove Due Date", image: .vadivamSolid("circle-x")) { date = nil }
          .labelStyle(.iconOnly)
          .buttonStyle(.borderless)
          .foregroundStyle(.secondary)
      }
    } else {
      Button("Add Due Date", image: .vadivam("calendar")) { date = .now }
    }
  }
}

/// "Unassigned" plus every member, marking the current user "(you)".
struct AssigneePicker: View {
  @Binding var selection: String
  let members: [Member]
  let currentUserId: String?

  var body: some View {
    Picker("Assignee", selection: $selection) {
      Text("Unassigned").tag("")
      ForEach(members) { member in
        Text(member.userId == currentUserId ? "\(member.displayName) (you)" : member.displayName)
          .tag(member.userId)
      }
    }
  }
}
