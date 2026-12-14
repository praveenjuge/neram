package com.praveenjuge.neram.ui.common

import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.lifecycle.HasDefaultViewModelProviderFactory
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner

val LocalWorkspaceViewModelStoreOwner =
    staticCompositionLocalOf<ViewModelStoreOwner> { error("Outside a WorkspaceScope") }

@Composable
fun WorkspaceScope(vararg keys: Any?, content: @Composable () -> Unit) {
    // The activity's factory is Hilt's, so `hiltViewModel()` works inside this scope.
    val activity = LocalActivity.current as HasDefaultViewModelProviderFactory
    val owner =
        remember(*keys) {
            object : ViewModelStoreOwner, HasDefaultViewModelProviderFactory by activity {
                override val viewModelStore = ViewModelStore()
            }
        }
    DisposableEffect(owner) { onDispose { owner.viewModelStore.clear() } }
    CompositionLocalProvider(
        LocalViewModelStoreOwner provides owner,
        LocalWorkspaceViewModelStoreOwner provides owner,
        content = content,
    )
}
