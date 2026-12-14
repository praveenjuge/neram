package com.praveenjuge.neram

import android.content.Context
import io.sentry.Sentry
import io.sentry.android.core.SentryAndroid
import io.sentry.protocol.User

object CrashReporting {
    fun start(context: Context) {
        val dsn = BuildConfig.SENTRY_DSN
        if (dsn.isEmpty()) return
        SentryAndroid.init(context) { options ->
            options.dsn = dsn
            options.environment = if (BuildConfig.DEBUG) "development" else "production"
        }
    }

    fun setUser(id: String?) {
        if (!Sentry.isEnabled()) return
        Sentry.setUser(id?.let { User().apply { this.id = it } })
    }
}
