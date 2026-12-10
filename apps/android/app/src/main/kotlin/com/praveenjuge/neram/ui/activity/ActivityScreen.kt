package com.praveenjuge.neram.ui.activity

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.praveenjuge.neram.data.NeramClient
import com.praveenjuge.neram.data.PagedQuery
import com.praveenjuge.neram.data.Queries
import com.praveenjuge.neram.data.model.ActivityItem
import com.praveenjuge.neram.data.model.DocumentId
import com.praveenjuge.neram.ui.common.LocalUserId
import com.praveenjuge.neram.ui.common.LocalWorkspaceViewModelStoreOwner
import com.praveenjuge.neram.ui.common.Message
import com.praveenjuge.neram.ui.common.TopLevelScreen
import com.praveenjuge.neram.ui.common.pageFooter
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import javax.inject.Inject
import kotlinx.coroutines.launch

@HiltViewModel
class ActivityViewModel @Inject constructor(client: NeramClient) : ViewModel() {
    private val feed = PagedQuery(pageSize = 30) { Queries.activity(it) }
    val state = feed.state

    init {
        viewModelScope.launch { feed.run(client) }
    }

    fun loadMore() = feed.loadMore()

    fun retry() = feed.retry()
}

/** Workspace history, newest first. Rows about a task open it. */
@Composable
fun ActivityScreen(
    /** Opens a task, at the comment the row is about when there is one. */
    onOpenTask: (task: DocumentId, comment: DocumentId?) -> Unit,
    viewModel: ActivityViewModel = hiltViewModel(LocalWorkspaceViewModelStoreOwner.current),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    TopLevelScreen("Activity") { padding ->
        val error = state.error
        when {
            error != null && state.items.isEmpty() ->
                Message(
                    padding,
                    "Couldn't load activity",
                    error.message ?: "Something went wrong.",
                    viewModel::retry,
                )
            state.status == PagedQuery.Status.LoadingFirstPage ->
                Box(Modifier.fillMaxWidth().padding(padding).padding(24.dp), Alignment.Center) {
                    CircularProgressIndicator()
                }
            state.items.isEmpty() ->
                Message(
                    padding,
                    "No activity yet",
                    "Actions across this workspace will show up here.",
                )
            else ->
                LazyColumn(contentPadding = padding) {
                    state.items
                        .groupBy { it.day }
                        .forEach { (day, dayItems) ->
                            item(key = "day-$day") {
                                Text(
                                    dayLabel(day),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier =
                                        Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp),
                                )
                            }
                            items(dayItems, key = { it.id }) { item ->
                                // Only rows about a task in a project link somewhere, as on the
                                // web.
                                val taskId = item.taskId?.takeIf { item.projectId != null }
                                ActivityRow(
                                    item,
                                    isMine = item.actorUserId == LocalUserId.current,
                                    modifier =
                                        if (taskId == null) Modifier
                                        else
                                            Modifier.clickable {
                                                onOpenTask(taskId, item.commentId)
                                            },
                                )
                            }
                        }
                    pageFooter(
                        state,
                        viewModel::loadMore,
                        "Older activity loads when you're back online.",
                    )
                }
        }
    }
}

private val ActivityItem.day: LocalDate
    get() = Instant.ofEpochMilli(createdAt.toLong()).atZone(ZoneId.systemDefault()).toLocalDate()

/** "Today", "Yesterday", then the date, as on the web. */
private fun dayLabel(day: LocalDate): String {
    val today = LocalDate.now()
    return when (day) {
        today -> "Today"
        today.minusDays(1) -> "Yesterday"
        else ->
            day.format(
                DateTimeFormatter.ofPattern(if (day.year == today.year) "MMM d" else "MMM d, yyyy")
            )
    }
}

private val timeFormat = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)

@Composable
private fun ActivityRow(item: ActivityItem, isMine: Boolean, modifier: Modifier) {
    val context =
        item.projectName ?: item.sprintNumber?.let { "Sprint ${it.toInt()}" } ?: "Workspace"
    val time =
        Instant.ofEpochMilli(item.createdAt.toLong())
            .atZone(ZoneId.systemDefault())
            .format(timeFormat)
    ListItem(
        modifier = modifier,
        supportingContent = {
            Column {
                item.commentExcerpt?.let {
                    Text("“$it”", maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Text("$context · $time", style = MaterialTheme.typography.labelMedium)
            }
        },
    ) {
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(fontWeight = FontWeight.Medium)) {
                    append(if (isMine) "You" else item.actorName)
                }
                append(" ${item.action}")
            }
        )
    }
}
