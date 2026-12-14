package com.praveenjuge.neram

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import com.praveenjuge.neram.data.Account
import com.praveenjuge.neram.ui.DeepLinkRouter
import com.praveenjuge.neram.ui.RootScreen
import com.praveenjuge.neram.ui.theme.NeramTheme
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var links: DeepLinkRouter
    @Inject lateinit var account: Account

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // A recreated activity has already handled the link it was started with.
        if (savedInstanceState == null) handle(intent)
        setContent { NeramTheme { RootScreen() } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    override fun onResume() {
        super.onResume()
        finishSignIn()
    }

    private fun handle(intent: Intent?) {
        val url = intent?.dataString ?: return
        if (url.startsWith(AUTH_CALLBACK)) finishSignIn() else links.open(url)
    }

    private fun finishSignIn() {
        if (account.state.value != Account.State.SigningIn) return
        lifecycleScope.launch { runCatching { account.finishSignIn() } }
    }

    companion object {
        const val AUTH_CALLBACK = "neram://auth"
    }
}
