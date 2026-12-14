package com.praveenjuge.neram.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf

object LocalUserId {
    private val local = staticCompositionLocalOf<String?> { null }

    val current: String?
        @Composable get() = local.current

    @Composable
    fun Provide(userId: String, content: @Composable () -> Unit) {
        CompositionLocalProvider(local provides userId, content = content)
    }
}
