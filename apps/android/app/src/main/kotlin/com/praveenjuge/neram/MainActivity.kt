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

    /** Links that arrive while the app is open (the activity is single-top). */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    /**
     * Coming back from the browser, by its `neram://auth` link or any other way: collect the
     * session if the person approved the sign-in. Nothing happens unless a sign-in is open.
     */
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
        /** Where the web's approval page sends the browser back to the app. */
        const val AUTH_CALLBACK = "neram://auth"
    }
}
