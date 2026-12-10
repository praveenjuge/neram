package com.praveenjuge.neram.ui.common

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.praveenjuge.neram.data.Account
import com.praveenjuge.neram.data.Calls
import com.praveenjuge.neram.data.NeramClient
import com.praveenjuge.neram.data.Queries
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.launch

/** The top bar's workspace switcher and account menu, in place of the web's shell. */
@HiltViewModel
class WorkspaceMenuViewModel
@Inject
constructor(private val account: Account, private val client: NeramClient) : ViewModel() {
    val workspaces = LiveQuery(viewModelScope) { client.observe(Queries.myWorkspaces) }
    val me = LiveQuery(viewModelScope) { client.observe(Queries.me) }
    val action = ActionState()

    /** Opens [organizationId]; the app reopens on it. */
    fun switchTo(organizationId: String) {
        viewModelScope.launch { account.useWorkspace(organizationId) }
    }

    /** Creates a workspace and opens it. */
    suspend fun create(name: String) = action.run {
        val created = client.run(Calls.createWorkspace(name.trim()))
        account.useWorkspace(created.organizationId)
    }

    fun signOut() {
        viewModelScope.launch { account.signOut() }
    }
}

/** The active workspace's mark; opens the list of workspaces. */
@Composable
fun WorkspaceSwitcher(viewModel: WorkspaceMenuViewModel = hiltViewModel()) {
    val workspaces by viewModel.workspaces.state.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    val list = (workspaces as? Live.Loaded)?.value.orEmpty()
    val active = list.firstOrNull { it.active }
    IconButton(onClick = { open = true }) { UserAvatar(active?.name ?: "Neram", size = 32.dp) }
    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
        list.forEach { workspace ->
            DropdownMenuItem(
                text = {
                    Column {
                        Text(workspace.name)
                        Text(
                            workspace.slug,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
                trailingIcon = {
                    if (workspace.active) Icon(Icons.Outlined.Check, contentDescription = "Active")
                },
                onClick = {
                    open = false
                    if (!workspace.active) viewModel.switchTo(workspace.organizationId)
                },
            )
        }
        if (list.isNotEmpty()) HorizontalDivider()
        DropdownMenuItem(
            text = { Text("New workspace") },
            leadingIcon = { Icon(Icons.Outlined.Add, contentDescription = null) },
            onClick = {
                open = false
                creating = true
            },
        )
    }
    if (creating) CreateWorkspaceDialog(viewModel) { creating = false }
}

@Composable
private fun CreateWorkspaceDialog(viewModel: WorkspaceMenuViewModel, onDismiss: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val busy = viewModel.action.running
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New workspace") },
        text = {
            Column {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it.take(80) },
                    label = { Text("Name") },
                    singleLine = true,
                )
                viewModel.action.error?.let {
                    Text(
                        it.message ?: "Try again.",
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { scope.launch { if (viewModel.create(name)) onDismiss() } },
                enabled = name.isNotBlank() && !busy,
            ) {
                Text("Create")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/** The signed-in person; offers sign-out. */
@Composable
fun AccountButton(viewModel: WorkspaceMenuViewModel = hiltViewModel()) {
    val me by viewModel.me.state.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    val user = (me as? Live.Loaded)?.value
    val label = user?.name?.takeIf { it.isNotBlank() } ?: user?.email ?: "Account"
    IconButton(onClick = { open = true }) { UserAvatar(label, size = 32.dp) }
    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
        if (user != null) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text(label, style = MaterialTheme.typography.titleSmall)
                if (user.email != null && user.email != label) {
                    Text(
                        user.email,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            HorizontalDivider()
        }
        DropdownMenuItem(
            text = { Text("Sign out") },
            leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Logout, contentDescription = null) },
            onClick = {
                open = false
                viewModel.signOut()
            },
        )
    }
}
