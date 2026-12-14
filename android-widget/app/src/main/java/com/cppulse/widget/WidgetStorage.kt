package com.cppulse.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Only stores a tiny, explicitly user-shared snapshot; never auth tokens,
 * account identifiers, personal details or Firebase credentials.
 */
object WidgetStorage {
    private const val PREFS = "pulse_widget_summary"
    private const val KEY_STREAK = "streak"
    private const val KEY_GOAL = "goal"
    private const val KEY_CONTEST = "contest"
    private const val KEY_CONTEST_TIME = "contest_time"
    private const val KEY_UPDATED = "updated"
    private const val KEY_SYNCED = "synced"
    private const val PREFIX = "CP_PULSE_WIDGET_V1\n"
    private const val WEB_URL = "https://cp-pulse-eta.vercel.app/#profile"

    fun acceptSharedText(context: Context, raw: String?): String {
        val snapshot = raw?.takeIf { it.length <= 2048 }?.trim()?.removePrefix("\uFEFF")?.replace("\r\n", "\n")
        if (snapshot == null || !snapshot.startsWith(PREFIX)) {
            return "This isn't CP Pulse widget data. Use Profile → Prepare Widget Data → Update Android Widget."
        }
        return try {
            if (saveSnapshot(context, JSONObject(snapshot.substring(PREFIX.length)))) {
                "Widget updated! Add it from Home Screen → Widgets → CP Pulse Widget."
            } else {
                "Invalid widget data. Refresh the summary on CP Pulse and share it again."
            }
        } catch (_: Exception) {
            "Invalid widget data. Refresh the summary on CP Pulse and share it again."
        }
    }

    fun saveSnapshot(context: Context, data: JSONObject): Boolean {
        if (data.optInt("v") != 1) return false
        val streak = data.optInt("streak", -1)
        val percent = data.optInt("percent", -1)
        if (streak !in 0..9999 || percent !in 0..100) return false
        val goal = data.getString("goal")
        val contest = data.getString("contest")
        val contestTime = data.optString("contestTime", "")
        val updated = data.getString("updated")
        if (goal.length > 32 || contest.length > 90 || contestTime.length > 40 || updated.length > 40) return false

        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt(KEY_STREAK, streak)
            .putString(KEY_GOAL, goal)
            .putString(KEY_CONTEST, contest)
            .putString(KEY_CONTEST_TIME, contestTime)
            .putString(KEY_UPDATED, updated)
            .putBoolean(KEY_SYNCED, true)
            .apply()
        refreshWidgets(context)
        return true
    }

    fun clearSummary(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        refreshWidgets(context)
    }

    fun hasData(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_SYNCED, false)

    fun readableSummary(context: Context): String {
        if (!hasData(context)) return "No data yet. Open CP Pulse in Chrome and update your widget from Profile."
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return "${p.getInt(KEY_STREAK, 0)}-day streak • ${p.getString(KEY_GOAL, "—")}\nNext: ${p.getString(KEY_CONTEST, "No upcoming contest")}" 
    }

    fun refreshWidgets(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val component = ComponentName(context, PulseAppWidgetProvider::class.java)
        for (id in manager.getAppWidgetIds(component)) render(context, manager, id)
    }

    fun render(context: Context, manager: AppWidgetManager, widgetId: Int) {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val hasData = p.getBoolean(KEY_SYNCED, false)
        val views = RemoteViews(context.packageName, R.layout.widget_pulse)
        views.setTextViewText(R.id.widget_streak, if (hasData) "${p.getInt(KEY_STREAK, 0)}-day streak" else "— streak")
        views.setTextViewText(R.id.widget_goal, if (hasData) p.getString(KEY_GOAL, "—") else "— weekly goal")
        val contest = if (hasData) p.getString(KEY_CONTEST, "No upcoming contest") else "Sync from CP Pulse"
        val iso = p.getString(KEY_CONTEST_TIME, "") ?: ""
        val time = readableDate(iso)
        views.setTextViewText(R.id.widget_contest, "Next: $contest${if (time.isNotEmpty()) " • $time" else ""}")
        views.setTextViewText(R.id.widget_updated, if (hasData) "Last synced: ${readableDate(p.getString(KEY_UPDATED, "") ?: "")}" else "Tap to open CP Pulse")
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(WEB_URL))
        val pending = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        views.setOnClickPendingIntent(R.id.widget_root, pending)
        manager.updateAppWidget(widgetId, views)
    }

    private fun readableDate(iso: String): String {
        if (iso.isBlank()) return ""
        return try {
            val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            parser.timeZone = TimeZone.getTimeZone("UTC")
            val date: Date = parser.parse(iso) ?: return ""
            SimpleDateFormat("MMM d, h:mm a", Locale.getDefault()).format(date)
        } catch (_: Exception) { "" }
    }
}
