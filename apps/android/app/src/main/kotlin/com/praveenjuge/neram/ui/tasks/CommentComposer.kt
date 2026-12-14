package com.praveenjuge.neram.ui.tasks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import com.praveenjuge.neram.data.MentionText
import com.praveenjuge.neram.data.model.Member
import com.praveenjuge.neram.data.model.Mention
import com.praveenjuge.neram.data.prefixUtf16
import com.praveenjuge.neram.ui.common.UserAvatar

private const val COMMENT_LIMIT = 5000

/** Mention tokens (subject to label) as a flat list of strings, which a Bundle can hold. */
private val tokenSaver =
    listSaver<List<Pair<String, String>>, String>(
        save = { tokens -> tokens.flatMap { listOf(it.first, it.second) } },
        restore = { flat -> flat.chunked(2).map { it[0] to it[1] } },
    )

@Composable
fun CommentComposer(
    members: List<Member>,
    enabled: Boolean,
    running: Boolean,
    onSubmit: (body: String, mentions: List<Mention>, onDone: (Boolean) -> Unit) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "Write a comment…",
    initialBody: String = "",
    initialMentions: List<Mention> = emptyList(),
    autoFocus: Boolean = false,
    onCancel: (() -> Unit)? = null,
    onPosted: () -> Unit = {},
) {
    var value by
        rememberSaveable(stateSaver = TextFieldValue.Saver) {
            mutableStateOf(TextFieldValue(initialBody, TextRange(initialBody.length)))
        }
    var tokens by
        rememberSaveable(stateSaver = tokenSaver) {
            mutableStateOf(initialMentions.map { it.subject to it.label })
        }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (autoFocus) focus.requestFocus() }

    val caret = value.selection.takeIf { it.collapsed }?.start
    val query = caret?.takeIf { focused }?.let { MentionText.query(value.text, it) }
    val matches =
        query
            ?.let { found ->
                val needle = found.query.lowercase()
                members
                    .filter { needle.isEmpty() || it.displayName.lowercase().contains(needle) }
                    .take(8)
            }
            .orEmpty()

    fun insert(member: Member) {
        val found = query ?: return
        val start = found.start
        val end = start + 1 + found.query.length
        val insertion = "@${member.displayName} "
        val text = value.text.replaceRange(start, end, insertion)
        if (text.length > COMMENT_LIMIT) return
        value = TextFieldValue(text, TextRange(start + insertion.length))
        tokens = tokens + (member.userId to member.displayName)
    }

    fun submit() {
        val text = value.text
        if (text.isBlank()) return
        onSubmit(text, MentionText.mentions(text, tokens)) { posted ->
            if (posted && value.text == text) {
                value = TextFieldValue("")
                tokens = emptyList()
                onPosted()
            }
        }
    }

    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (matches.isNotEmpty()) {
            Column {
                matches.forEach { member ->
                    ListItem(
                        modifier = Modifier.clickable { insert(member) },
                        colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                        leadingContent = { UserAvatar(member.displayName) },
                    ) {
                        Text("@${member.displayName}")
                    }
                }
            }
        }
        OutlinedTextField(
            value = value,
            onValueChange = { next ->
                val text = next.text.prefixUtf16(COMMENT_LIMIT)
                value =
                    if (text == next.text) next
                    else
                        TextFieldValue(
                            text,
                            TextRange(next.selection.end.coerceAtMost(text.length)),
                        )
            },
            placeholder = { Text(placeholder) },
            enabled = enabled,
            minLines = 2,
            maxLines = 10,
            modifier =
                Modifier.fillMaxWidth().focusRequester(focus).onFocusChanged {
                    focused = it.isFocused
                },
        )
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
        ) {
            onCancel?.let { TextButton(onClick = it, enabled = !running) { Text("Cancel") } }
            Button(
                onClick = ::submit,
                enabled = enabled && !running && value.text.isNotBlank(),
            ) {
                Text(if (running) "Posting…" else "Post")
            }
        }
    }
}
