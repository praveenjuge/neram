package com.praveenjuge.neram.data

import android.os.Build
import java.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/**
 * The signed-in account: a Convex Auth session kept in [SessionStore].
 *
 * Signing in uses the web's device approval page (`/device`) in a browser tab: [startSignIn] asks
 * the backend for a request and returns the page to open, the person approves it and picks a
 * workspace, and the page sends them back to `neram://auth`. [finishSignIn] then collects the
 * session with the secret device code, which never leaves this app. The same flow signs in the CLI;
 * see packages/convex/convex/deviceAuth.ts.
 */
class Account(
    private val http: ConvexHttp,
    private val store: SessionStore,
    private val clientName: String = "Neram for ${Build.MODEL ?: "Android"}",
    private val now: () -> Long = System::currentTimeMillis,
) {
    sealed interface State {
        data object Loading : State

        /** [message] explains why the last sign-in or session ended, when it did not by choice. */
        data class SignedOut(val message: String? = null) : State

        /** A sign-in is open in the browser. */
        data object SigningIn : State

        data class SignedIn(val userKey: String, val workspaceId: String?) : State
    }

    private val _state = MutableStateFlow<State>(State.Loading)
    val state: StateFlow<State> = _state.asStateFlow()

    private val lock = Mutex()
    private var auth = StoredAuth()

    /** Reads the stored session. Call once at startup, off the main thread. */
    suspend fun load() = lock.withLock {
        auth = store.read()
        publish()
    }

    /** Starts a sign-in and returns the page to open in the browser. */
    suspend fun startSignIn(): String = lock.withLock {
        val started =
            http
                .mutation(
                    "deviceAuth:start",
                    buildJsonObject {
                        put("clientName", JsonPrimitive(clientName.take(80)))
                        put("returnToApp", JsonPrimitive(true))
                    },
                )
                .jsonObject
        val expiresIn = started.number("expiresIn") ?: 600.0
        save(
            auth.copy(
                pendingDeviceCode = started.text("deviceCode"),
                pendingExpiresAt = now() + (expiresIn * 1000).toLong(),
            )
        )
        _state.value = State.SigningIn
        started.text("verificationUriComplete")
    }

    /**
     * Collects the session once the person has answered in the browser. Safe to call any number of
     * times (when `neram://auth` opens the app, and whenever it returns to the foreground): while
     * the request is unanswered, the app stays in [State.SigningIn].
     */
    suspend fun finishSignIn() = lock.withLock {
        val deviceCode = auth.pendingDeviceCode ?: return@withLock
        if ((auth.pendingExpiresAt ?: 0) <= now()) {
            return@withLock endSignIn("The sign-in expired. Try again.")
        }
        val result =
            http
                .mutation(
                    "deviceAuth:poll",
                    buildJsonObject { put("deviceCode", JsonPrimitive(deviceCode)) },
                )
                .jsonObject
        when (result.text("status")) {
            "approved" -> {
                val accessToken = result.text("accessToken")
                val me =
                    http.query("users:me", JsonObject(emptyMap()), token = accessToken)
                        as? JsonObject ?: throw NeramError.SignedOut
                val current = runCatching {
                    http
                        .query(
                            "organizations:current",
                            JsonObject(emptyMap()),
                            token = accessToken,
                        )
                        .jsonObject["organization"]
                        ?.jsonObject
                        ?.text("organizationId")
                }
                    .getOrNull()
                save(
                    StoredAuth(
                        session =
                            StoredSession(
                                accessToken = accessToken,
                                refreshToken = result.text("refreshToken"),
                                expiresAt = expiryMillis(accessToken) ?: (now() + 60_000),
                                userKey = me.text("userKey"),
                                workspaceId = current,
                            )
                    )
                )
                publish()
            }
            "denied" -> endSignIn("Sign-in was cancelled in the browser.")
            "expired" -> endSignIn("The sign-in expired. Try again.")
            // "pending" or "slow_down": not answered yet.
            else -> Unit
        }
    }

    /** Abandons a sign-in that is still open in the browser. */
    suspend fun cancelSignIn() = lock.withLock { endSignIn(null) }

    private fun endSignIn(message: String?) {
        save(auth.copy(pendingDeviceCode = null, pendingExpiresAt = null))
        _state.value = auth.session?.let(::signedIn) ?: State.SignedOut(message)
    }

    /**
     * A valid access token, refreshed when it is within [REFRESH_WINDOW_MS] of expiring. Throws
     * [NeramError.SignedOut] when there is no session or the server ended it.
     */
    suspend fun accessToken(): String = lock.withLock {
        val session = auth.session ?: throw NeramError.SignedOut
        if (session.expiresAt - now() > REFRESH_WINDOW_MS) return@withLock session.accessToken
        val result =
            http
                .mutation(
                    "auth:refreshSession",
                    buildJsonObject { put("refreshToken", JsonPrimitive(session.refreshToken)) },
                )
                .jsonObject
        if (result.text("kind") != "rotated") {
            save(StoredAuth())
            _state.value = State.SignedOut("Your session ended. Sign in again.")
            throw NeramError.SignedOut
        }
        val tokens = result["tokens"]!!.jsonObject
        val accessToken = tokens.text("accessToken")
        val next =
            session.copy(
                accessToken = accessToken,
                refreshToken = tokens.text("refreshToken"),
                expiresAt = expiryMillis(accessToken) ?: (now() + 60_000),
            )
        save(auth.copy(session = next))
        accessToken
    }

    /** Remembers the workspace this session works in; the app opens it. */
    suspend fun useWorkspace(workspaceId: String?) = lock.withLock {
        val session = auth.session ?: return@withLock
        if (session.workspaceId == workspaceId) return@withLock
        save(auth.copy(session = session.copy(workspaceId = workspaceId)))
        publish()
    }

    /** Ends the session on the server (best effort) and forgets it here. */
    suspend fun signOut() = lock.withLock {
        val refreshToken = auth.session?.refreshToken
        save(StoredAuth())
        _state.value = State.SignedOut()
        if (refreshToken != null) {
            runCatching {
                http.mutation(
                    "auth:signOut",
                    buildJsonObject { put("refreshToken", JsonPrimitive(refreshToken)) },
                )
            }
        }
    }

    private fun save(next: StoredAuth) {
        auth = next
        store.write(next)
    }

    private fun publish() {
        _state.value =
            when {
                auth.session != null -> signedIn(auth.session!!)
                auth.pendingDeviceCode != null -> State.SigningIn
                else -> State.SignedOut()
            }
    }

    private fun signedIn(session: StoredSession) =
        State.SignedIn(session.userKey, session.workspaceId)

    companion object {
        /** Refresh this long before the access token expires (tokens last a minute). */
        const val REFRESH_WINDOW_MS = 15_000L

        /** The JWT's `exp`, in ms. */
        fun expiryMillis(token: String): Long? {
            val parts = token.split(".")
            if (parts.size != 3) return null
            return runCatching {
                val payload = Base64.getUrlDecoder().decode(parts[1])
                val claims = NeramJson.parseToJsonElement(String(payload)).jsonObject
                claims["exp"]?.jsonPrimitive?.doubleOrNull?.let { (it * 1000).toLong() }
            }
                .getOrNull()
        }

        private fun JsonObject.text(key: String): String =
            this[key]?.jsonPrimitive?.contentOrNull
                ?: throw NeramError.Unexpected("Missing $key in the response")

        private fun JsonObject.number(key: String): Double? =
            this[key]?.jsonPrimitive?.let { it.doubleOrNull ?: it.longOrNull?.toDouble() }
    }
}
