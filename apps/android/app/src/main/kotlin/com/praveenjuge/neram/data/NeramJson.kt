package com.praveenjuge.neram.data

import kotlinx.serialization.json.Json

val NeramJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}
