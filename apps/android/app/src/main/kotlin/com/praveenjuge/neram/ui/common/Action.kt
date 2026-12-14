package com.praveenjuge.neram.ui.common

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.praveenjuge.neram.data.NeramError

class ActionState {
    var running by mutableStateOf(false)
        private set

    var error by mutableStateOf<NeramError?>(null)

    suspend fun run(work: suspend () -> Unit): Boolean {
        running = true
        return try {
            work()
            true
        } catch (failure: NeramError) {
            error = failure
            false
        } finally {
            running = false
        }
    }
}

@Composable
fun ActionErrorDialog(state: ActionState, title: String = "Something Went Wrong") {
    val error = state.error ?: return
    AlertDialog(
        onDismissRequest = { state.error = null },
        title = { Text(title) },
        text = { Text(error.message ?: "Try again.") },
        confirmButton = { TextButton(onClick = { state.error = null }) { Text("OK") } },
    )
}

@Composable
fun ConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Text(message) },
        confirmButton = {
            TextButton(
                onClick = {
                    onDismiss()
                    onConfirm()
                }
            ) {
                Text(confirmLabel)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
