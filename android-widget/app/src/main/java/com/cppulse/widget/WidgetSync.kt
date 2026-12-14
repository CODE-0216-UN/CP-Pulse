package com.cppulse.widget

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import org.json.JSONObject
import java.io.IOException
import java.net.URL
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection

object WidgetSync {
    private const val PREFS = "pulse_widget_connection"
    private const val TOKEN = "device_token"
    private const val JOB_ID = 5101
    private const val ORIGIN = "https://cp-pulse-eta.vercel.app"
    private val pairCode = Regex("cppair_[a-zA-Z0-9_-]{43}")
    private val deviceToken = Regex("cpwidget_[a-zA-Z0-9_-]{43}")

    enum class Result { UPDATED, OFFLINE, DISCONNECTED }

    private fun preferences(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun isPairCode(code: String) = pairCode.matches(code)

    fun connected(context: Context) = preferences(context).contains(TOKEN)

    fun pair(context: Context, code: String): Boolean {
        require(isPairCode(code))
        val response = request("/api/widget-connection/claim", "POST", code) ?: return false
        val token = JSONObject(response).getString("deviceToken")
        if (!deviceToken.matches(token)) throw IOException("Invalid widget credential")
        synchronized(this) {
            WidgetStorage.clearSummary(context)
            preferences(context).edit().putString(TOKEN, token).apply()
            if (!schedule(context)) throw IOException("Android could not schedule widget updates")
        }
        return true
    }

    @Synchronized
    fun schedule(context: Context): Boolean {
        if (!connected(context)) return false
        val scheduler = context.getSystemService(JobScheduler::class.java)
        if (scheduler.getPendingJob(JOB_ID) != null) return true
        val job = JobInfo.Builder(JOB_ID, ComponentName(context, WidgetSyncJob::class.java))
            .setPeriodic(TimeUnit.MINUTES.toMillis(30))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true)
            .build()
        return scheduler.schedule(job) == JobScheduler.RESULT_SUCCESS
    }

    fun refresh(context: Context): Result {
        val token = preferences(context).getString(TOKEN, null) ?: return Result.DISCONNECTED
        return try {
            val response = request("/api/widget-sync", "GET", token)
            synchronized(this) {
                if (preferences(context).getString(TOKEN, null) != token) return Result.DISCONNECTED
                if (response == null) {
                    clear(context)
                    return Result.DISCONNECTED
                }
                if (WidgetStorage.saveSnapshot(context, JSONObject(response))) Result.UPDATED else Result.OFFLINE
            }
        } catch (_: Exception) {
            Result.OFFLINE
        }
    }

    fun disconnect(context: Context): Boolean {
        val token = preferences(context).getString(TOKEN, null) ?: return true
        val remotelyDisconnected = try {
            request("/api/widget-sync", "DELETE", token)
            true
        } catch (_: Exception) {
            false
        }
        synchronized(this) {
            if (preferences(context).getString(TOKEN, null) == token) clear(context)
        }
        return remotelyDisconnected
    }

    private fun clear(context: Context) {
        preferences(context).edit().remove(TOKEN).apply()
        context.getSystemService(JobScheduler::class.java).cancel(JOB_ID)
        WidgetStorage.clearSummary(context)
    }

    private fun request(path: String, method: String, credential: String): String? {
        val connection = URL(ORIGIN + path).openConnection() as HttpsURLConnection
        try {
            connection.requestMethod = method
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 12_000
            connection.readTimeout = 18_000
            connection.useCaches = false
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Authorization", "Bearer $credential")
            return when (connection.responseCode) {
                200 -> connection.inputStream.use { stream ->
                    val bytes = ByteArray(4097)
                    var size = 0
                    while (size < bytes.size) {
                        val count = stream.read(bytes, size, bytes.size - size)
                        if (count < 0) break
                        size += count
                    }
                    if (size == bytes.size) throw IOException("Widget response too large")
                    String(bytes, 0, size, Charsets.UTF_8)
                }
                401, 403 -> null
                else -> throw IOException("Widget service temporarily unavailable")
            }
        } finally {
            connection.disconnect()
        }
    }
}
