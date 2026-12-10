package com.praveenjuge.neram

import android.app.Application
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class NeramApp : Application() {
    override fun onCreate() {
        super.onCreate()
        CrashReporting.start(this)
    }
}
