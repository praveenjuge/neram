package com.praveenjuge.neram.ui

import android.content.Context
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.praveenjuge.neram.ui.common.LocalUserId
import com.praveenjuge.neram.ui.common.WorkspaceScope

@Composable
fun RootScreen(viewModel: RootViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val isConnected by viewModel.isConnected.collectAsStateWithLifecycle()
    val problem by viewModel.links.problem.collectAsStateWithLifecycle()
    Surface(Modifier.fillMaxSize()) {
        when (val current = state) {
            RootViewModel.UiState.Loading -> Progress()
            is RootViewModel.UiState.SignedOut -> SignIn(viewModel, current.message)
            RootViewModel.UiState.SigningIn -> WaitingForBrowser(viewModel)
            RootViewModel.UiState.ChooseWorkspace -> WorkspacePicker(viewModel)
            RootViewModel.UiState.Opening -> Progress("Opening your workspace…")
            is RootViewModel.UiState.Failed -> WorkspaceUnavailable(current.message, viewModel)
            // Each user and workspace, and the switch from saved to live data, gets fresh screens
            // and view models, so every query subscribes again with the current workspace's auth.
            is RootViewModel.UiState.Ready ->
                WorkspaceScope(current) {
                    LocalUserId.Provide(current.userId) {
                        MainScaffold(isConnected, viewModel.links, current.workspaceId)
                    }
                }
        }
    }
    problem?.let { message ->
        AlertDialog(
            onDismissRequest = viewModel.links::dismissProblem,
            title = { Text("Couldn't open that link") },
            text = { Text(message) },
            confirmButton = {
                TextButton(onClick = viewModel.links::dismissProblem) { Text("OK") }
            },
        )
    }
}

/** Opens a page in a Custom Tab, which keeps the browser's sign-in cookies. */
fun openInBrowser(context: Context, url: String) {
    CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, url.toUri())
}

@Composable
private fun CenteredColumn(content: @Composable () -> Unit) {
    Box(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()),
        Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 420.dp).fillMaxWidth().padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            content()
        }
    }
}

@Composable
private fun ProblemText(message: String?) {
    if (message == null) return
    Text(message, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
}

@Composable
private fun SignIn(viewModel: RootViewModel, message: String?) {
    val context = LocalContext.current
    val problem by viewModel.problem.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    CenteredColumn {
        Text("Neram", style = MaterialTheme.typography.displaySmall)
        Text(
            "Projects and tasks for your workspace. Sign in or create an account in your browser.",
            textAlign = TextAlign.Center,
            style = MaterialTheme.typography.bodyLarge,
        )
        ProblemText(problem ?: message)
        Button(
            onClick = { viewModel.signIn { openInBrowser(context, it) } },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Sign in")
        }
    }
}

@Composable
private fun WaitingForBrowser(viewModel: RootViewModel) {
    val context = LocalContext.current
    val problem by viewModel.problem.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    CenteredColumn {
        CircularProgressIndicator()
        Text("Finish signing in", style = MaterialTheme.typography.titleLarge)
        Text(
            "Approve the request in your browser. Neram opens again on its own.",
            textAlign = TextAlign.Center,
        )
        ProblemText(problem)
        Button(
            onClick = { viewModel.resumeSignIn { openInBrowser(context, it) } },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Open the browser again")
        }
        OutlinedButton(
            onClick = viewModel::checkSignIn,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("I've approved it")
        }
        TextButton(onClick = viewModel::cancelSignIn) { Text("Cancel") }
    }
}

@Composable
private fun WorkspacePicker(viewModel: RootViewModel) {
    val workspaces by viewModel.workspaces.collectAsStateWithLifecycle()
    val problem by viewModel.problem.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    var name by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(Unit) { viewModel.loadWorkspaces() }
    CenteredColumn {
        Text("Choose a workspace", style = MaterialTheme.typography.titleLarge)
        val list = workspaces
        when {
            list == null && busy -> CircularProgressIndicator()
            list.isNullOrEmpty() -> Text("You're not in a workspace yet. Create one to start.")
            else ->
                Column(Modifier.fillMaxWidth()) {
                    list.forEach { workspace ->
                        ListItem(
                            supportingContent = { Text(workspace.slug) },
                            trailingContent = {
                                TextButton(
                                    onClick = { viewModel.openWorkspace(workspace.organizationId) },
                                    enabled = !busy,
                                ) {
                                    Text("Open")
                                }
                            },
                        ) {
                            Text(workspace.name)
                        }
                    }
                }
        }
        HorizontalDivider()
        OutlinedTextField(
            value = name,
            onValueChange = { name = it.take(80) },
            label = { Text("New workspace name") },
            singleLine = true,
            keyboardOptions =
                KeyboardOptions(
                    capitalization = KeyboardCapitalization.Words,
                    imeAction = ImeAction.Done,
                ),
            keyboardActions =
                KeyboardActions(
                    onDone = { if (name.isNotBlank()) viewModel.createWorkspace(name) }
                ),
            modifier = Modifier.fillMaxWidth(),
        )
        Button(
            onClick = { viewModel.createWorkspace(name) },
            enabled = !busy && name.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Create workspace")
        }
        ProblemText(problem)
        TextButton(onClick = viewModel::signOut) { Text("Sign out") }
    }
}

@Composable
private fun Progress(label: String? = null) {
    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CircularProgressIndicator()
        if (label != null) Text(label, style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
private fun WorkspaceUnavailable(message: String, viewModel: RootViewModel) {
    CenteredColumn {
        Text("Couldn't open this workspace", style = MaterialTheme.typography.titleLarge)
        Text(message, textAlign = TextAlign.Center)
        Button(onClick = viewModel::retry) { Text("Try Again") }
        OutlinedButton(onClick = { viewModel.openWorkspace(null) }) {
            Text("Choose another workspace")
        }
        TextButton(onClick = viewModel::signOut) { Text("Sign out") }
    }
}
