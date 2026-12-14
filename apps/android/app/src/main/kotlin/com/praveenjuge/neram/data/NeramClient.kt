package com.praveenjuge.neram.data

import android.content.Context
import dev.convex.android.ConvexClientWithAuth
import dev.convex.android.ConvexError
import dev.convex.android.InternalError
import dev.convex.android.ServerError
import dev.convex.android.WebSocketState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.JsonElement

class NeramClient(
    private val context: Context,
    deploymentUrl: String,
    private val cache: QueryCache,
    account: Account,
) {
    val convex = ConvexClientWithAuth(deploymentUrl, SessionAuth(account))

    @Volatile private var scope: String? = null

    @Volatile private var live = false

    val isLive: Boolean
        get() = live

    suspend fun activate(userId: String, workspaceId: String) {
        detach()
        connect()
        run(Calls.setActiveWorkspace(workspaceId))
        scope = cacheScope(userId, workspaceId)
        live = true
    }

    suspend fun connect() {
        convex.login(context).getOrElse { throw NeramError.from(it) }
    }

    suspend fun <T> fetch(query: Query<T>): T {
        val result =
            try {
                convex.subscribe<JsonElement>(query.name, query.args).first()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Throwable) {
                throw NeramError.from(error)
            }
        val element = result.getOrElse { throw NeramError.from(it) }
        return runCatching { NeramJson.decodeFromJsonElement(query.serializer, element) }
            .getOrElse { throw NeramError.Unexpected("Couldn't read ${query.name}: ${it.message}") }
    }

    private fun detach() {
        scope = null
        live = false
    }

    fun hasSavedData(userId: String, workspaceId: String): Boolean =
        cache.has(cacheScope(userId, workspaceId))

    fun useSavedData(userId: String, workspaceId: String) {
        live = false
        scope = cacheScope(userId, workspaceId)
    }

    suspend fun signOut() {
        detach()
        convex.logout(context)
        cache.clear()
    }

    fun <T> observe(query: Query<T>, cached: Boolean = true): Flow<T> = flow {
        val current = scope
        var showedSaved = false
        if (cached && current != null) {
            cache.read(query.key, current)?.let { json ->
                runCatching { NeramJson.decodeFromString(query.serializer, json) }
                    .onSuccess {
                        emit(it)
                        showedSaved = true
                    }
            }
        }
        if (!live) {
            if (!showedSaved) throw NeramError.NotSaved
            awaitCancellation()
        }
        convex
            .subscribe<JsonElement>(query.name, query.args)
            // Starting a subscription can throw the client's own errors (for example
            // "channel closed" when the connection drops); surface them like any other failure.
            .catch { throw NeramError.from(it) }
            .collect { result ->
                if (current != scope) throw CancellationException("Workspace changed")
                val element = result.getOrElse { throw NeramError.from(it) }
                val value = runCatching {
                    NeramJson.decodeFromJsonElement(query.serializer, element)
                }
                    .getOrElse {
                        throw NeramError.Unexpected("Couldn't read ${query.name}: ${it.message}")
                    }
                emit(value)
                if (cached && current != null) cache.write(element.toString(), query.key, current)
            }
    }

    suspend fun <T> run(call: Call<T>): T {
        val element: JsonElement =
            try {
                when (call.kind) {
                    Call.Kind.Mutation -> convex.mutation<JsonElement>(call.name, call.args)
                    Call.Kind.Action -> convex.action<JsonElement>(call.name, call.args)
                }
            } catch (error: ConvexError) {
                throw NeramError.from(error)
            } catch (error: ServerError) {
                throw NeramError.from(error)
            } catch (error: InternalError) {
                throw NeramError.from(error)
            }
        return runCatching { NeramJson.decodeFromJsonElement(call.serializer, element) }
            .getOrElse { throw NeramError.Unexpected("Couldn't read ${call.name}: ${it.message}") }
    }

    val isConnected: Flow<Boolean> =
        convex.webSocketStateFlow.map { it == WebSocketState.CONNECTED }.distinctUntilChanged()

    val reconnects: Flow<Unit> = isConnected.drop(1).filter { it }.map {}

    suspend fun awaitReconnect() {
        reconnects.first()
    }

    val isOnline: Boolean
        get() = convex.webSocketStateFlow.value == WebSocketState.CONNECTED

    private fun cacheScope(userId: String, workspaceId: String) = "${userId}__$workspaceId"
}
