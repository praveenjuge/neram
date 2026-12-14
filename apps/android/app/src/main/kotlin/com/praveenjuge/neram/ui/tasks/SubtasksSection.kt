package com.praveenjuge.neram.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.praveenjuge.neram.data.Call
import com.praveenjuge.neram.data.Calls
import com.praveenjuge.neram.data.model.DocumentId
import com.praveenjuge.neram.data.model.Subtask
import com.praveenjuge.neram.data.prefixUtf16
import com.praveenjuge.neram.ui.common.Live
import com.praveenjuge.vadivam.VadivamIcons
import com.praveenjuge.vadivam.icons.X

private const val SUBTASK_LIMIT = 200

class SubtaskEdits(
    private val taskId: DocumentId,
    private val run: (Call<*>, (Boolean) -> Unit) -> Unit,
) {
    var newTitle by mutableStateOf("")
        private set

    var adding by mutableStateOf(false)
        private set

    private val edits = mutableStateMapOf<DocumentId, FieldEdit>()

    fun changeNewTitle(value: String) {
        newTitle = value.replace('\n', ' ').prefixUtf16(SUBTASK_LIMIT)
    }

    fun add() {
        val title = newTitle.trim()
        if (title.isEmpty() || adding) return
        adding = true
        run(Calls.createSubtask(taskId, title)) { added ->
            if (added && newTitle.trim() == title) newTitle = ""
            adding = false
        }
    }

    private fun edit(id: DocumentId) = edits[id] ?: FieldEdit()

    private fun update(id: DocumentId, change: (FieldEdit) -> FieldEdit) {
        val next = change(edit(id))
        if (next.isIdle) edits.remove(id) else edits[id] = next
    }

    private fun known(subtask: Subtask) = edit(subtask.id).known(live = subtask.title)

    fun text(subtask: Subtask) = edit(subtask.id).draft ?: known(subtask)

    fun change(subtask: Subtask, value: String) {
        update(subtask.id) { it.copy(draft = value.replace('\n', ' ').prefixUtf16(SUBTASK_LIMIT)) }
    }

    fun commit(subtask: Subtask) {
        val id = subtask.id
        val value = edit(id).draft?.trim() ?: return
        if (value.isEmpty()) {
            update(id) { it.copy(draft = null) }
            return
        }
        if (value == known(subtask)) {
            update(id) { if (it.isSaving) it else it.copy(draft = null) }
            return
        }
        update(id) { it.beginSave(value) }
        run(Calls.renameSubtask(id, value)) { renamed ->
            update(id) {
                val ended = it.endSave()
                when {
                    !renamed -> ended.forget(saved = value)
                    ended.draft?.trim() == value -> ended.copy(draft = null)
                    else -> ended
                }
            }
        }
    }

    fun commitAll(subtasks: List<Subtask>) = subtasks.forEach(::commit)

    fun settle(subtask: Subtask) {
        update(subtask.id) { it.settle(live = subtask.title) }
    }
}

fun LazyListScope.subtasksSection(
    subtasks: Live<List<Subtask>>,
    viewModel: TaskViewModel,
    enabled: Boolean,
) {
    item(key = "subtasks-header") {
        Text(
            "Subtasks",
            style = MaterialTheme.typography.titleSmall,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
        )
    }
    when (subtasks) {
        is Live.Failed ->
            item(key = "subtasks-error") {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        subtasks.error.message ?: "Couldn't load subtasks.",
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = viewModel.subtasks::retry) { Text("Try Again") }
                }
            }
        is Live.Loaded -> {
            val rows = subtasks.value.sortedBy { it.position }
            if (rows.isEmpty()) {
                item(key = "subtasks-empty") {
                    Text(
                        "No subtasks yet.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
            items(rows, key = { it.id }) { subtask -> SubtaskRow(subtask, viewModel, enabled) }
        }
        Live.Loading -> {}
    }
    item(key = "subtasks-add") { AddSubtask(viewModel.subtaskEdits, enabled) }
}

@Composable
private fun AddSubtask(edits: SubtaskEdits, enabled: Boolean) {
    OutlinedTextField(
        value = edits.newTitle,
        onValueChange = edits::changeNewTitle,
        placeholder = { Text("Add a subtask") },
        enabled = enabled,
        singleLine = true,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { edits.add() }),
        modifier = Modifier.fillMaxWidth().padding(16.dp),
    )
}

@Composable
private fun SubtaskRow(subtask: Subtask, viewModel: TaskViewModel, enabled: Boolean) {
    val edits = viewModel.subtaskEdits
    var focused by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    LaunchedEffect(subtask.title) { edits.settle(subtask) }

    ListItem(
        leadingContent = {
            Checkbox(
                checked = subtask.completed,
                onCheckedChange = { viewModel.run(Calls.setSubtaskCompleted(subtask.id, it)) },
                enabled = enabled,
                modifier = Modifier.semantics { contentDescription = subtask.title },
            )
        },
        trailingContent = {
            IconButton(
                onClick = { viewModel.run(Calls.removeSubtask(subtask.id)) },
                enabled = enabled,
            ) {
                Icon(VadivamIcons.X, contentDescription = "Delete Subtask")
            }
        },
    ) {
        TextField(
            value = edits.text(subtask),
            onValueChange = { edits.change(subtask, it) },
            enabled = enabled,
            singleLine = true,
            textStyle =
                MaterialTheme.typography.bodyLarge.copy(
                    textDecoration = if (subtask.completed) TextDecoration.LineThrough else null,
                    color =
                        if (subtask.completed) MaterialTheme.colorScheme.onSurfaceVariant
                        else MaterialTheme.colorScheme.onSurface,
                ),
            colors =
                TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    disabledContainerColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                    disabledIndicatorColor = Color.Transparent,
                ),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
            modifier =
                Modifier.fillMaxWidth().onFocusChanged {
                    if (focused && !it.isFocused) edits.commit(subtask)
                    focused = it.isFocused
                },
        )
    }
}
