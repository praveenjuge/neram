package com.praveenjuge.neram.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.praveenjuge.neram.data.Call
import com.praveenjuge.neram.data.Calls
import com.praveenjuge.neram.data.DueDate
import com.praveenjuge.neram.data.NeramClient
import com.praveenjuge.neram.data.PagedQuery
import com.praveenjuge.neram.data.Queries
import com.praveenjuge.neram.data.model.TaskItem
import com.praveenjuge.neram.data.model.convexInstant
import com.praveenjuge.neram.data.prefixUtf16
import com.praveenjuge.neram.di.ApplicationScope
import com.praveenjuge.neram.ui.common.ActionErrorDialog
import com.praveenjuge.neram.ui.common.ActionState
import com.praveenjuge.neram.ui.common.ConfirmDialog
import com.praveenjuge.neram.ui.common.DetailScreen
import com.praveenjuge.neram.ui.common.Live
import com.praveenjuge.neram.ui.common.LiveContent
import com.praveenjuge.neram.ui.common.LiveQuery
import com.praveenjuge.neram.ui.common.LocalIsConnected
import com.praveenjuge.neram.ui.common.LocalUserId
import com.praveenjuge.neram.ui.common.Message
import com.praveenjuge.vadivam.VadivamIcons
import com.praveenjuge.vadivam.icons.EllipsisVertical
import com.praveenjuge.vadivam.icons.Trash
import com.praveenjuge.vadivam.icons.TriangleExclamationPoint
import dagger.assisted.Assisted
import dagger.assisted.AssistedFactory
import dagger.assisted.AssistedInject
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

private const val TITLE_LIMIT = 120
private const val DESCRIPTION_LIMIT = 2000

@HiltViewModel(assistedFactory = TaskViewModel.Factory::class)
class TaskViewModel
@AssistedInject
constructor(
    @Assisted("taskId") private val taskId: String,
    @Assisted("commentId") commentId: String?,
    private val client: NeramClient,
    @ApplicationScope private val outlivesScreen: CoroutineScope,
) : ViewModel() {
    val task = LiveQuery(viewModelScope) { client.observe(Queries.task(taskId)) }
    val projects = LiveQuery(viewModelScope) { client.observe(Queries.projectNames) }
    val subtasks = LiveQuery(viewModelScope) { client.observe(Queries.subtasks(taskId)) }
    val members = PagedQuery(pageSize = 100, loadsAllPages = true) { Queries.members(it) }
    val moves = TaskMoves(client, viewModelScope)
    val action = ActionState()
    val workspace = LiveQuery(viewModelScope) { client.observe(Queries.currentOrganization) }
    val comments = TaskComments(taskId, commentId, client, viewModelScope)

    val title =
        EditableField(
            action,
            allowsEmpty = false,
            normalize = { it.replace('\n', ' ').prefixUtf16(TITLE_LIMIT) },
        ) { value, expected ->
            client.run(Calls.updateTask(taskId, title = value, expectedTitle = expected))
        }

    val description =
        EditableField(
            action,
            allowsEmpty = true,
            normalize = { it.prefixUtf16(DESCRIPTION_LIMIT) },
        ) { value, expected ->
            client.run(
                Calls.updateTask(
                    taskId,
                    description = value,
                    expectedDescription =
                        if (expected.isEmpty()) Calls.ExpectedDescription.Empty
                        else Calls.ExpectedDescription.Text(expected),
                )
            )
        }

    init {
        viewModelScope.launch { members.run(client) }
    }

    fun commit(field: EditableField) = field.commit(outlivesScreen)

    fun keepMine(field: EditableField) = field.keepMine(viewModelScope)

    fun run(call: Call<*>, then: (Boolean) -> Unit = {}) {
        outlivesScreen.launch { then(action.run { client.run(call) }) }
    }

    fun delete(task: TaskItem): Deferred<Boolean> = outlivesScreen.async {
        action.run { client.run(Calls.removeTask(task.id, confirmCascade = true)) }
    }

    val subtaskEdits = SubtaskEdits(taskId, ::run)

    override fun onCleared() = saveDrafts()

    private fun saveDrafts() {
        commit(title)
        commit(description)
        (subtasks.state.value as? Live.Loaded)?.value?.let(subtaskEdits::commitAll)
    }

    @AssistedFactory
    interface Factory {
        fun create(
            @Assisted("taskId") taskId: String,
            @Assisted("commentId") commentId: String?,
        ): TaskViewModel
    }
}

@Composable
fun TaskScreen(
    taskId: String,
    onBack: () -> Unit,
    commentId: String? = null,
    viewModel: TaskViewModel =
        hiltViewModel<TaskViewModel, TaskViewModel.Factory> { it.create(taskId, commentId) },
) {
    val live by viewModel.task.state.collectAsStateWithLifecycle()
    var confirmingDelete by remember { mutableStateOf(false) }
    val current = (live as? Live.Loaded)?.value
    val enabled = LocalIsConnected.current
    val screenScope = rememberCoroutineScope()

    DetailScreen(
        "Task",
        onBack,
        actions = {
            if (current != null) {
                Box {
                    var menu by remember { mutableStateOf(false) }
                    IconButton(onClick = { menu = true }) {
                        Icon(VadivamIcons.EllipsisVertical, contentDescription = "More")
                    }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(
                            text = { Text("Delete Task…") },
                            leadingIcon = { Icon(VadivamIcons.Trash, null) },
                            enabled = enabled,
                            onClick = {
                                menu = false
                                confirmingDelete = true
                            },
                        )
                    }
                }
            }
        },
    ) { padding ->
        LiveContent(live, padding, viewModel.task::retry) { value ->
            LaunchedEffect(value) {
                viewModel.moves.reconcile(listOfNotNull(value))
                value?.let {
                    viewModel.title.settle(it.title)
                    viewModel.description.settle(it.description ?: "")
                }
            }
            val task = value?.let { viewModel.moves.apply(listOf(it)).first() }
            if (task == null) {
                Message(
                    padding,
                    "Task Unavailable",
                    "It was deleted, or you don't have access to it.",
                )
            } else {
                TaskForm(task, viewModel, padding, enabled)
            }
        }
    }

    if (confirmingDelete && current != null) {
        ConfirmDialog(
            title =
                "Delete this task, ${current.totalSubtasks.toInt()} subtasks, and " +
                    "${current.activeCommentCount.toInt()} active comments?",
            message = "This can't be undone.",
            confirmLabel = "Delete Task",
            onConfirm = {
                val deleted = viewModel.delete(current)
                screenScope.launch { if (deleted.await()) onBack() }
            },
            onDismiss = { confirmingDelete = false },
        )
    }
    TaskMoveDialogs(viewModel.moves)
    ActionErrorDialog(viewModel.action)
    ActionErrorDialog(viewModel.comments.action, "Couldn't Save Comment")
}

@Composable
private fun TaskForm(
    task: TaskItem,
    viewModel: TaskViewModel,
    padding: PaddingValues,
    enabled: Boolean,
) {
    val projects by viewModel.projects.state.collectAsStateWithLifecycle()
    val members by viewModel.members.state.collectAsStateWithLifecycle()
    val subtasks by viewModel.subtasks.state.collectAsStateWithLifecycle()
    val workspace by viewModel.workspace.state.collectAsStateWithLifecycle()
    val roots by viewModel.comments.roots.state.collectAsStateWithLifecycle()
    val focus = LocalFocusManager.current
    val list = rememberLazyListState()
    var sheet by remember { mutableStateOf<CommentSheet?>(null) }
    val membership = (workspace as? Live.Loaded)?.value
    val context =
        CommentContext(
            viewModel.comments,
            currentSubject = membership?.membership?.userId,
            isAdmin = membership?.isAdmin == true,
            enabled = enabled,
            onReply = { sheet = CommentSheet.Reply(it) },
            onEdit = { sheet = CommentSheet.Edit(it) },
        )
    val linked = viewModel.comments.linked
    LaunchedEffect(linked?.isLoaded) {
        if (linked?.isLoaded != true) return@LaunchedEffect
        linkedCommentIndex(linked, sectionStart = 1)?.let { list.animateScrollToItem(it) }
    }

    // Edge to edge, the keyboard draws over the screen: pad for it so focused fields scroll into
    // view above it.
    Box(Modifier.fillMaxWidth().imePadding(), Alignment.TopCenter) {
        LazyColumn(
            state = list,
            contentPadding = padding,
            modifier = Modifier.widthIn(max = 720.dp).fillMaxWidth(),
        ) {
            item(key = "fields") {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    ConflictBanner("title", viewModel.title) { viewModel.keepMine(viewModel.title) }
                    ConflictBanner("description", viewModel.description) {
                        viewModel.keepMine(viewModel.description)
                    }
                    TaskTitleField(
                        value = viewModel.title.text(task.title),
                        onValueChange = {
                            viewModel.title.change(it, task.title)
                            if ('\n' in it) focus.clearFocus()
                        },
                        onDone = { focus.clearFocus() },
                        enabled = enabled,
                        placeholder = "Title",
                        modifier = Modifier.commitOnBlur { viewModel.commit(viewModel.title) },
                    )
                    TaskDescriptionField(
                        value = viewModel.description.text(task.description ?: ""),
                        onValueChange = {
                            viewModel.description.change(it, task.description ?: "")
                        },
                        enabled = enabled,
                        modifier =
                            Modifier.commitOnBlur { viewModel.commit(viewModel.description) },
                    )
                    ProjectPicker(
                        selected = task.projectId,
                        projects = (projects as? Live.Loaded)?.value ?: emptyList(),
                        onSelect = {
                            if (it != task.projectId) {
                                viewModel.run(Calls.changeTaskProject(task.id, it))
                            }
                        },
                        enabled = enabled,
                    )
                    StatusPicker(
                        selected = task.status,
                        onSelect = { if (it != task.status) viewModel.moves.move(task, it) },
                        enabled = enabled,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    AssigneePicker(
                        selected = task.assigneeSubject ?: "",
                        members = members.items,
                        currentUserId = LocalUserId.current,
                        onSelect = {
                            if (it != (task.assigneeSubject ?: "")) {
                                viewModel.run(Calls.updateTask(task.id, assigneeSubject = it))
                            }
                        },
                        enabled = enabled,
                    )
                    DueDateField(
                        date = DueDate.parse(task.dueDate),
                        onChange = { date ->
                            viewModel.run(
                                Calls.updateTask(
                                    task.id,
                                    dueDate = date?.let(DueDate::format) ?: "",
                                )
                            )
                        },
                        enabled = enabled,
                    )
                    Text(
                        "Created ${day(task.createdAt)} · Updated ${day(task.updatedAt)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            linkedThreadSection(context)
            subtasksSection(subtasks, viewModel, enabled)
            commentsSection(context, members.items, roots)
        }
    }
    sheet?.let {
        CommentEditorSheet(it, viewModel.comments, members.items, enabled) { sheet = null }
    }
}

private val dayFormat = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

private fun day(milliseconds: Double): String =
    convexInstant(milliseconds).atZone(ZoneId.systemDefault()).format(dayFormat)

@Composable
private fun Modifier.commitOnBlur(commit: () -> Unit): Modifier {
    var focused by remember { mutableStateOf(false) }
    return onFocusChanged {
        if (focused && !it.isFocused) commit()
        focused = it.isFocused
    }
}

@Composable
private fun ConflictBanner(name: String, field: EditableField, onKeepMine: () -> Unit) {
    if (field.conflict == null) return
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(VadivamIcons.TriangleExclamationPoint, contentDescription = null)
                Text("The $name changed elsewhere.")
            }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            ) {
                TextButton(onClick = field::useLatest) { Text("Use Latest") }
                Button(onClick = onKeepMine) { Text("Keep Mine") }
            }
        }
    }
}
