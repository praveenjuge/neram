package com.praveenjuge.neram.data

import com.praveenjuge.neram.data.model.DocumentId
import com.praveenjuge.neram.data.model.TaskItem
import com.praveenjuge.neram.data.model.TaskStatus
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

object TaskOrdering {
    fun position(
        destination: List<TaskItem>,
        insertIndex: Int,
        movingId: DocumentId,
        nowMillis: Double = System.currentTimeMillis().toDouble(),
    ): Double {
        val list = destination.filter { it.id != movingId }
        val adjusted = destination.take(insertIndex.coerceAtLeast(0)).count { it.id != movingId }
        val before = list.getOrNull(adjusted - 1)
        val after = list.getOrNull(adjusted)
        return when {
            before == null && after == null -> nowMillis
            before == null -> after!!.position - 1
            after == null -> before.position + 1
            else -> (before.position + after.position) / 2
        }
    }

    fun positionInMixed(
        column: List<TaskItem>,
        insertIndex: Int,
        moving: TaskItem,
        nowMillis: Double = System.currentTimeMillis().toDouble(),
    ): Double {
        val sameProject = column.filter { it.projectId == moving.projectId }
        val index =
            column.take(insertIndex.coerceAtLeast(0)).count { it.projectId == moving.projectId }
        return position(sameProject, index, moving.id, nowMillis)
    }

    fun column(tasks: List<TaskItem>, status: TaskStatus): List<TaskItem> =
        tasks.filter { it.status == status }.sortedBy { it.position }
}

object DueDate {
    private val display = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

    fun parse(value: String?): LocalDate? = value?.let {
        try {
            LocalDate.parse(it)
        } catch (_: DateTimeParseException) {
            null
        }
    }

    fun format(date: LocalDate): String = date.toString()

    fun display(value: String?): String {
        if (value == null) return ""
        return parse(value)?.format(display) ?: value
    }
}

enum class DueFilter(val label: String) {
    Overdue("Overdue"),
    DueSoon("Due Soon"),
    NoDueDate("No Due Date");

    companion object {
        fun apply(
            tasks: List<TaskItem>,
            filters: Set<DueFilter>,
            today: LocalDate = LocalDate.now(),
        ): List<TaskItem> {
            if (filters.isEmpty()) return tasks
            val soon = today.plusDays(7)
            return tasks.filter { task ->
                val date = DueDate.parse(task.dueDate)
                val open = task.status != TaskStatus.Done
                (Overdue in filters && open && date != null && date < today) ||
                    (DueSoon in filters && open && date != null && date in today..soon) ||
                    (NoDueDate in filters && date == null)
            }
        }
    }
}

fun initials(name: String): String {
    val parts = name.split(Regex("\\s+")).filter { it.isNotEmpty() }
    val first = parts.firstOrNull() ?: return "?"
    if (parts.size == 1) return first.take(2).uppercase()
    return (first.take(1) + parts.last().take(1)).uppercase()
}
