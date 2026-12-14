package com.praveenjuge.neram.data

import kotlin.math.min
import kotlin.math.pow
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

class AppSession(private val client: NeramClient) {
    sealed interface Phase {
        data object Idle : Phase

        data object Activating : Phase

        data class Ready(val userId: String, val workspaceId: String, val live: Boolean) : Phase

        data class Failed(val message: String) : Phase
    }

    data class Identity(val userId: String?, val workspaceId: String?)

    private val _phase = MutableStateFlow<Phase>(Phase.Idle)
    val phase: StateFlow<Phase> = _phase.asStateFlow()
    private var userId: String? = null

    suspend fun follow(identities: Flow<Identity>) {
        identities.collectLatest { update(it.userId, it.workspaceId) }
    }

    private suspend fun update(userId: String?, workspaceId: String?) {
        if (userId == null || (this.userId != null && userId != this.userId)) {
            client.signOut()
            this.userId = null
            _phase.value = Phase.Idle
        }
        if (userId == null) return
        this.userId = userId
        if (workspaceId == null) {
            _phase.value = Phase.Idle
            return
        }
        if (_phase.value == Phase.Ready(userId, workspaceId, live = true)) return
        open(userId, workspaceId)
    }

    private suspend fun open(userId: String, workspaceId: String) {
        val saved = client.hasSavedData(userId, workspaceId)
        _phase.value = Phase.Activating
        var failures = 0
        while (true) {
            try {
                coroutineScope {
                    val fallback =
                        if (saved && _phase.value !is Phase.Ready)
                            launch {
                                delay(SAVED_DATA_AFTER_MS)
                                showSaved(userId, workspaceId)
                            }
                        else null
                    client.activate(userId, workspaceId)
                    fallback?.cancel()
                }
                _phase.value = Phase.Ready(userId, workspaceId, live = true)
                return
            } catch (failure: NeramError) {
                if (failure is NeramError.Server || !saved) {
                    _phase.value = Phase.Failed(message(failure))
                    return
                }
                showSaved(userId, workspaceId)
                failures += 1
                withTimeoutOrNull(retryDelayMs(failures)) { client.awaitReconnect() }
            }
        }
    }

    private fun showSaved(userId: String, workspaceId: String) {
        client.useSavedData(userId, workspaceId)
        _phase.value = Phase.Ready(userId, workspaceId, live = false)
    }

    private fun message(error: NeramError): String =
        if (error !is NeramError.Server && !client.isOnline)
            "You're offline. Connect to the internet to open this workspace."
        else error.message ?: "Couldn't open this workspace."

    companion object {
        const val SAVED_DATA_AFTER_MS = 3_000L

        fun retryDelayMs(failures: Int): Long =
            (min(30.0, 2.0.pow(min(failures, 5))) * 1000).toLong()
    }
}
