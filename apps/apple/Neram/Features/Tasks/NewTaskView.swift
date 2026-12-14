import NeramKit
import SwiftUI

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
          TaskTitleField(text: $title, prompt: "Task Title")
            .onReturn { if canCreate { Task { await create() } } }
            .focused($titleFocused)
            .onChange(of: title) { _, value in
              if value.utf16.count > Self.titleLimit {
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
          ProjectPicker(
            selection: $selectedProject, projects: projects.value ?? [], allowsNone: true)
          AssigneePicker(
            selection: $assignee, members: members.all, currentUserId: account.userKey)
          DueDateField(date: $dueDate)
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
    .onAppear { selectedProject = projectId }
  }

  private var trimmedTitle: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }

  private var canCreate: Bool {
    !trimmedTitle.isEmpty && !action.isRunning && session.isConnected
  }

  private func create() async {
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

struct TaskTitleField: View {
  @Binding var text: String
  var prompt = "Title"
  private var returnAction: (() -> Void)?

  init(text: Binding<String>, prompt: String = "Title") {
    _text = text
    self.prompt = prompt
  }

  func onReturn(_ action: @escaping () -> Void) -> TaskTitleField {
    var field = self
    field.returnAction = action
    return field
  }

  var body: some View {
    TextField(prompt, text: returnAction == nil ? $text : returnSubmitsText, axis: .vertical)
      .font(.title3.weight(.semibold))
  }

  private var returnSubmitsText: Binding<String> {
    Binding {
      text
    } set: { value in
      guard value.contains("\n") else {
        text = value
        return
      }
      text = value.replacingOccurrences(of: "\n", with: "")
      returnAction?()
    }
  }
}

struct TaskDescriptionField: View {
  @Binding var text: String

  var body: some View {
    TextField("Description", text: $text, axis: .vertical)
      .lineLimit(2...12)
  }
}

struct ProjectPicker: View {
  @Binding var selection: DocumentID?
  let projects: [ProjectName]
  var allowsNone = false

  var body: some View {
    Picker("Project", selection: $selection) {
      if allowsNone {
        Text("None").tag(DocumentID?.none)
      }
      ForEach(projects) { project in
        Label {
          Text(project.name)
        } icon: {
          Image(.vadivam(ProjectStyle.icon(project.icon).iconName))
        }
        .tag(Optional(project.id))
      }
    }
    .labelStyle(.titleOnly)
  }
}

struct DueDateField: View {
  @Binding var date: Date?

  var body: some View {
    Toggle(
      "Due Date",
      isOn: Binding(
        get: { date != nil },
        set: { date = $0 ? Calendar.current.startOfDay(for: .now) : nil }))
    if let current = date {
      DatePicker(
        "Date", selection: Binding(get: { current }, set: { date = $0 }),
        displayedComponents: .date)
    }
  }
}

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
