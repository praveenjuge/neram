package com.praveenjuge.neram.data.model

import java.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.nullable
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

typealias DocumentId = String

@Serializable
enum class OrganizationRole {
    @SerialName("org:admin") Admin,
    @SerialName("org:member") Member,
}

@Serializable
enum class TaskStatus(val label: String) {
    @SerialName("todo") Todo("Todo"),
    @SerialName("inProgress") InProgress("In Progress"),
    @SerialName("done") Done("Done"),
}

@Serializable
data class Page<T>(
    val page: List<T>,
    val isDone: Boolean,
    val continueCursor: String,
    val splitCursor: String? = null,
    @Serializable(with = PageStatus.OrNullSerializer::class) val pageStatus: PageStatus? = null,
)

enum class PageStatus {
    SplitRecommended,
    SplitRequired;

    object OrNullSerializer : KSerializer<PageStatus?> {
        override val descriptor =
            PrimitiveSerialDescriptor("PageStatus", PrimitiveKind.STRING).nullable

        override fun deserialize(decoder: Decoder): PageStatus? {
            val name = (decoder as JsonDecoder).decodeJsonElement().jsonPrimitive.contentOrNull
            return entries.firstOrNull { it.name == name }
        }

        override fun serialize(encoder: Encoder, value: PageStatus?) {
            if (value == null) encoder.encodeNull() else encoder.encodeString(value.name)
        }
    }
}

/** Convex timestamps are milliseconds since the Unix epoch, sent as float64. */
fun convexInstant(milliseconds: Double): Instant = Instant.ofEpochMilli(milliseconds.toLong())
