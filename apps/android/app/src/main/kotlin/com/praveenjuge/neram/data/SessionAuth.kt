package com.praveenjuge.neram.data

import android.content.Context
import dev.convex.android.AuthProvider
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Authenticates Convex with the [Account]'s Convex Auth session, the same kind of session the web
 * app and the CLI use.
 *
 * Access tokens last about a minute. The Convex client only asks for a new one after its socket
 * drops, so this provider refreshes ahead of expiry, like convex-js, and pushes each token through
 * `onIdToken`.
 */
class SessionAuth(
    private val account: Account,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
) : AuthProvider<String> {
    private var generation = 0
    private var refresh: Job? = null
    private val lock = Any()

    override suspend fun login(context: Context, onIdToken: (String?) -> Unit): Result<String> =
        start(onIdToken)

    override suspend fun loginFromCache(onIdToken: (String?) -> Unit): Result<String> =
        start(onIdToken)

    override suspend fun logout(context: Context): Result<Void?> {
        synchronized(lock) {
            refresh?.cancel()
            refresh = null
            generation += 1
        }
        return Result.success(null)
    }

    override fun extractIdToken(authResult: String): String = authResult

    private suspend fun start(onIdToken: (String?) -> Unit): Result<String> {
        val token =
            try {
                account.accessToken()
            } catch (error: NeramError) {
                return Result.failure(error)
            }
        synchronized(lock) {
            refresh?.cancel()
            generation += 1
            val current = generation
            refresh = scope.launch { keepFresh(token, current, onIdToken) }
        }
        return Result.success(token)
    }

    private suspend fun CoroutineScope.keepFresh(
        first: String,
        current: Int,
        onIdToken: (String?) -> Unit,
    ) {
        var wait = refreshDelaySeconds(first)
        var failures = 0
        while (isActive) {
            delay((wait * 1000).toLong())
            if (!isCurrent(current)) return
            try {
                val next = account.accessToken()
                if (!isCurrent(current)) return
                onIdToken(next)
                failures = 0
                wait = refreshDelaySeconds(next)
            } catch (signedOut: NeramError.SignedOut) {
                return
            } catch (error: NeramError) {
                failures += 1
                wait = retryDelaySeconds(failures)
            }
        }
    }

    private fun isCurrent(current: Int) = synchronized(lock) { generation == current }

    companion object {
        const val REFRESH_LEAD_SECONDS = 15.0

        fun retryDelaySeconds(failures: Int): Double = min(30.0, 2.0.pow(min(failures, 5)))

        fun refreshDelaySeconds(
            token: String,
            nowSeconds: Double = System.currentTimeMillis() / 1000.0,
        ): Double {
            val expiry = expirySeconds(token) ?: return 45.0
            return max(5.0, expiry - nowSeconds - REFRESH_LEAD_SECONDS)
        }

        fun expirySeconds(token: String): Double? = Account.expiryMillis(token)?.div(1000.0)
    }
}
