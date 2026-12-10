package com.praveenjuge.neram.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.praveenjuge.neram.CrashReporting
import com.praveenjuge.neram.data.Account
import com.praveenjuge.neram.data.AppSession
import com.praveenjuge.neram.data.Calls
import com.praveenjuge.neram.data.NeramClient
import com.praveenjuge.neram.data.NeramError
import com.praveenjuge.neram.data.Queries
import com.praveenjuge.neram.data.model.WorkspaceSummary
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Signed out → sign in through the browser. Signed in without a workspace → the workspace picker.
 * Otherwise the app, once Convex has opened the session's workspace (or its saved data while it
 * can't be opened online yet).
 */
@HiltViewModel
class RootViewModel
@Inject
constructor(
    private val account: Account,
    private val session: AppSession,
    private val client: NeramClient,
    val links: DeepLinkRouter,
) : ViewModel() {
    sealed interface UiState {
        data object Loading : UiState

        data class SignedOut(val message: String?) : UiState

        /** The sign-in page is open in the browser. */
        data object SigningIn : UiState

        data object ChooseWorkspace : UiState

        data object Opening : UiState

        data class Failed(val message: String) : UiState

        /** [live] is false while showing saved data. */
        data class Ready(val userId: String, val workspaceId: String, val live: Boolean) : UiState
    }

    private data class Identity(val loaded: Boolean, val userId: String?, val workspaceId: String?)

    private val identity =
        account.state
            .map {
                when (it) {
                    is Account.State.SignedIn -> Identity(true, it.userKey, it.workspaceId)
                    Account.State.Loading -> Identity(false, null, null)
                    else -> Identity(true, null, null)
                }
            }
            .distinctUntilChanged()

    /** Bumped by Try Again, so the same identity is opened again. */
    private val attempt = MutableStateFlow(0)

    private val _problem = MutableStateFlow<String?>(null)
    /** Why the last sign-in or workspace action failed, shown on the current screen. */
    val problem: StateFlow<String?> = _problem.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    /** The page the open sign-in uses, to show it again. */
    private var signInUrl: String? = null

    init {
        viewModelScope.launch(Dispatchers.IO) {
            if (account.state.value == Account.State.Loading) account.load()
        }
        // A new identity cancels an opening still in progress (it may be waiting for the network).
        viewModelScope.launch {
            combine(identity.filter { it.loaded }, attempt) { identity, _ -> identity }
                .collectLatest {
                    CrashReporting.setUser(it.userId)
                    session.update(it.userId, it.workspaceId)
                }
        }
        // A link to another workspace switches to it once signed in; a newer link or identity
        // cancels a switch in progress.
        viewModelScope.launch {
            combine(links.pending, identity.filter { it.loaded }) { link, identity ->
                    link to identity
                }
                .collectLatest { (link, identity) ->
                    if (link != null && identity.userId != null) {
                        links.switchWorkspaceIfNeeded(link, identity.workspaceId)
                    }
                }
        }
    }

    val state: StateFlow<UiState> =
        combine(account.state, identity, session.phase) { account, identity, phase ->
                when {
                    account is Account.State.SignedOut -> UiState.SignedOut(account.message)
                    account == Account.State.SigningIn -> UiState.SigningIn
                    !identity.loaded -> UiState.Loading
                    identity.userId == null -> UiState.SignedOut(null)
                    identity.workspaceId == null -> UiState.ChooseWorkspace
                    phase is AppSession.Phase.Ready &&
                        phase.userId == identity.userId &&
                        phase.workspaceId == identity.workspaceId ->
                        UiState.Ready(phase.userId, phase.workspaceId, phase.live)
                    phase is AppSession.Phase.Failed -> UiState.Failed(phase.message)
                    else -> UiState.Opening
                }
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    val isConnected: StateFlow<Boolean> =
        client.isConnected.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)

    fun retry() {
        attempt.value += 1
    }

    fun dismissProblem() {
        _problem.value = null
    }

    /** Starts a sign-in and hands the page to [open] (a browser tab). */
    fun signIn(open: (String) -> Unit) = task {
        val url = account.startSignIn()
        signInUrl = url
        open(url)
    }

    /** Shows the open sign-in's page again, or starts over when it's gone. */
    fun resumeSignIn(open: (String) -> Unit) {
        val url = signInUrl ?: return signIn(open)
        open(url)
    }

    /** Checks whether the person has answered in the browser. */
    fun checkSignIn() = task { account.finishSignIn() }

    fun cancelSignIn() = task {
        signInUrl = null
        account.cancelSignIn()
    }

    /** Signing out also drops Convex auth and saved data (through the identity collector). */
    fun signOut() = task { account.signOut() }

    // The workspace picker, for a session that has no workspace.

    private val _workspaces = MutableStateFlow<List<WorkspaceSummary>?>(null)
    val workspaces: StateFlow<List<WorkspaceSummary>?> = _workspaces.asStateFlow()

    fun loadWorkspaces() = task {
        client.connect()
        _workspaces.value = client.fetch(Queries.myWorkspaces)
    }

    fun openWorkspace(organizationId: String?) = task { account.useWorkspace(organizationId) }

    fun createWorkspace(name: String) = task {
        client.connect()
        val created = client.run(Calls.createWorkspace(name.trim()))
        account.useWorkspace(created.organizationId)
    }

    private fun task(block: suspend () -> Unit) {
        viewModelScope.launch {
            _busy.value = true
            _problem.value = null
            try {
                block()
            } catch (error: NeramError) {
                _problem.value = error.message
            } finally {
                _busy.value = false
            }
        }
    }
}
