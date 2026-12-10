package com.praveenjuge.neram.data

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Calls Convex functions over its HTTP API (`/api/query`, `/api/mutation`). Sign-in, refresh, and
 * sign-out run here rather than on the WebSocket client, because that client's auth depends on the
 * very tokens these calls produce.
 */
open class ConvexHttp(private val deploymentUrl: String) {
    /** Sends one request and returns the response body; open so tests can stub the network. */
    protected open suspend fun post(path: String, body: String, token: String?): String =
        withContext(Dispatchers.IO) {
            val connection = URL("${deploymentUrl.trimEnd('/')}/api/$path").openConnection()
            connection as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
                connection.outputStream.use { it.write(body.toByteArray()) }
                val stream =
                    if (connection.responseCode in 200..299) connection.inputStream
                    else
                        connection.errorStream
                            ?: throw IOException("HTTP ${connection.responseCode}")
                stream.bufferedReader().use { it.readText() }
            } finally {
                connection.disconnect()
            }
        }

    suspend fun mutation(name: String, args: JsonObject, token: String? = null): JsonElement =
        call("mutation", name, args, token)

    suspend fun query(name: String, args: JsonObject, token: String? = null): JsonElement =
        call("query", name, args, token)

    private suspend fun call(
        kind: String,
        name: String,
        args: JsonObject,
        token: String?,
    ): JsonElement {
        val body = buildJsonObject {
            put("path", JsonPrimitive(name))
            put("args", args)
            put("format", JsonPrimitive("json"))
        }
            .toString()
        val text =
            try {
                post(kind, body, token)
            } catch (error: IOException) {
                throw NeramError.Unexpected(error.message ?: "Network error")
            }
        return parseResponse(text)
    }

    companion object {
        /**
         * `{"status":"success","value":…}`, or `{"status":"error","errorMessage":…,"errorData":…}`
         * where `errorData` is a Neram `{code, message}` payload for deliberate errors.
         */
        fun parseResponse(text: String): JsonElement {
            val response = runCatching {
                NeramJson.parseToJsonElement(text).jsonObject
            }
                .getOrElse { throw NeramError.Unexpected("Unreadable response") }
            if (response["status"]?.jsonPrimitive?.content == "success") {
                return response["value"] ?: JsonNull
            }
            val data = response["errorData"]
            if (data is JsonObject) {
                runCatching { NeramJson.decodeFromJsonElement(ServerError.serializer(), data) }
                    .onSuccess { throw NeramError.Server(it) }
            }
            throw NeramError.Unexpected(
                response["errorMessage"]?.jsonPrimitive?.content ?: "Request failed"
            )
        }
    }
}
