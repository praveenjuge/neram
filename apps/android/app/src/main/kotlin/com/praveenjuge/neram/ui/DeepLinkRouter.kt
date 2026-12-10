package com.praveenjuge.neram.ui

import com.praveenjuge.neram.data.Account
import com.praveenjuge.neram.data.DeepLink
import com.praveenjuge.neram.data.NeramClient
import com.praveenjuge.neram.data.NeramError
import com.praveenjuge.neram.data.Queries
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Holds the App Link being opened until the app can show it. A link to another workspace switches
 * to it first (the same path as the workspace switcher), then the main screen opens the page.
 * Mirrors the Apple app's `DeepLinkRouter`.
 */
@Singleton
class DeepLinkRouter
@Inject
constructor(private val account: Account, private val client: NeramClient) {
    private val _pending = MutableStateFlow<DeepLink?>(null)
    val pending: StateFlow<DeepLink?> = _pending.asStateFlow()

    private val _problem = MutableStateFlow<String?>(null)
    /** Why the last link couldn't open, shown once. */
    val problem: StateFlow<String?> = _problem.asStateFlow()

    private val _slugs = MutableStateFlow<Map<String, String>>(emptyMap())
    /** Workspace ids to slugs, from the last lookup; [take] needs the active one's. */
    val slugs: StateFlow<Map<String, String>> = _slugs.asStateFlow()

    fun open(url: String?) {
        val link = url?.let(DeepLink::parse) ?: return
        _problem.value = null
        // The workspace picker link only brings the app forward.
        _pending.value = link.takeIf { it.slug != null }
    }

    fun dismissProblem() {
        _problem.value = null
    }

    /** Takes the pending link if it belongs to the active workspace, [workspaceId]. */
    fun take(workspaceId: String): DeepLink? {
        val link = _pending.value ?: return null
        if (link.slug == null || link.slug != _slugs.value[workspaceId]) return null
        _pending.value = null
        return link
    }

    /**
     * Makes [link]'s workspace active when it isn't already. Signed-out users keep the link until
     * they sign in. Runs from a `collectLatest`, so a newer link cancels this one; results for a
     * replaced link are ignored.
     */
    suspend fun switchWorkspaceIfNeeded(link: DeepLink, activeWorkspaceId: String?) {
        val workspaces =
            try {
                client.connect()
                client.fetch(Queries.myWorkspaces)
            } catch (error: NeramError) {
                fail(link, error.message ?: "Couldn't switch to that workspace.")
                return
            }
        _slugs.value = workspaces.associate { it.organizationId to it.slug }
        val target = workspaces.firstOrNull { it.slug == link.slug }
        if (target == null) {
            fail(link, "You're not a member of that workspace, or it no longer exists.")
            return
        }
        if (target.organizationId != activeWorkspaceId) account.useWorkspace(target.organizationId)
    }

    private fun fail(link: DeepLink, message: String) {
        if (_pending.value != link) return
        _pending.value = null
        _problem.value = message
    }
}
