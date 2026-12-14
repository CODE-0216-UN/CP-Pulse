package com.cppulse.widget

import android.app.job.JobParameters
import android.app.job.JobService
import android.os.Handler
import android.os.Looper

class WidgetSyncJob : JobService() {
    private val main = Handler(Looper.getMainLooper())
    private var running: JobParameters? = null

    override fun onStartJob(params: JobParameters): Boolean {
        running = params
        Thread({
            val result = WidgetSync.refresh(applicationContext)
            main.post {
                if (running === params) {
                    running = null
                    jobFinished(params, result == WidgetSync.Result.OFFLINE)
                }
            }
        }, "CP Pulse widget refresh").start()
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        running = null
        return WidgetSync.connected(applicationContext)
    }
}
