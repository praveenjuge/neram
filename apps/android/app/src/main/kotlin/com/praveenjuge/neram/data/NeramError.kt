package com.praveenjuge.neram.data

import dev.convex.android.ClientException
import dev.convex.android.ConvexError
import dev.convex.android.toError
import kotlinx.serialization.Serializable

@Serializable
data class ServerError(
    val code: String,
    val message: String,
    val field: String? = null,
    val latestValue: String? = null,
    val unfinishedCount: Double? = null,
    val totalSubtasks: Double? = null,
    val completedSubtasks: Double? = null,
    val subtaskCount: Double? = null,
    val commentCount: Double? = null,
)

sealed class NeramError(message: String) : Exception(message) {
    data class Server(val payload: ServerError) : NeramError(payload.message)

    data object SignedOut : NeramError("Sign in to continue.")

    data object NotSaved :
        NeramError("This isn't saved on this device yet. Connect to the internet to load it.")

    data class Unexpected(val detail: String) : NeramError("Something went wrong. Try again.")

    val code: String?
        get() = (this as? Server)?.payload?.code

    companion object {
        fun from(error: Throwable): NeramError =
            when (error) {
                is NeramError -> error
                is ClientException -> from(error.toError())
                is ConvexError ->
                    runCatching { NeramJson.decodeFromString(ServerError.serializer(), error.data) }
                        .map { Server(it) }
                        .getOrElse { Unexpected(error.data) }
                else -> Unexpected(error.toString())
            }
    }
}
