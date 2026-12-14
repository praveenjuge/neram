package com.praveenjuge.neram.ui.tasks

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.praveenjuge.neram.data.NeramError
import com.praveenjuge.neram.ui.common.ActionState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class EditableField(
    private val action: ActionState,
    private val allowsEmpty: Boolean,
    private val normalize: (String) -> String,
    private val save: suspend (value: String, expected: String) -> Unit,
) {
    data class Conflict(val mine: String, val latest: String?)

    private var draft by mutableStateOf("")
    private var base by mutableStateOf<String?>(null)
    private var saving by mutableIntStateOf(0)
    private var saved by mutableStateOf<String?>(null)

    var conflict by mutableStateOf<Conflict?>(null)
        private set

    fun text(live: String): String = if (base == null) known(live) else draft

    fun change(value: String, live: String) {
        if (base == null) base = known(live)
        draft = normalize(value)
    }

    fun commit(scope: CoroutineScope) {
        val expected = base ?: return
        val value = draft.trim()
        val invalid = !allowsEmpty && value.isEmpty()
        if (invalid) draft = expected
        if (value == expected || invalid) {
            if (saving == 0) base = null
            return
        }
        base = value
        scope.launch { send(value, expected) }
    }

    fun settle(live: String) {
        val value = saved ?: return
        if (live == value || saving == 0) saved = null
    }

    fun useLatest() {
        conflict = null
        base = null
        draft = ""
        saved = null
    }

    fun keepMine(scope: CoroutineScope) {
        val conflict = conflict ?: return
        scope.launch { send(conflict.mine, conflict.latest ?: "") }
    }

    private fun known(live: String) = saved ?: live

    private suspend fun send(value: String, expected: String) {
        saving += 1
        var keepsDraft = false
        try {
            withContext(NonCancellable) { save(value, expected) }
            saved = value
            conflict = null
        } catch (error: NeramError) {
            val payload = (error as? NeramError.Server)?.payload
            if (payload?.code == "EDIT_CONFLICT") {
                conflict = Conflict(value, payload.latestValue)
            } else {
                if (base == value) base = expected
                keepsDraft = true
                action.error = error
            }
        } finally {
            saving -= 1
        }
        if (!keepsDraft && saving == 0 && base == value && draft.trim() == value) base = null
    }
}
