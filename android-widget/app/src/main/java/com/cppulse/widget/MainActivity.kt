package com.cppulse.widget

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Companion for the home-screen widget. Account sign-in stays in the browser. */
class MainActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var current: TextView
    private lateinit var pasteBox: EditText
    private lateinit var connection: TextView
    private lateinit var refreshButton: Button
    private lateinit var disconnectButton: Button
    private var busy = false
    private var pairingDialog: AlertDialog? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createUI()
        if (WidgetSync.connected(this)) WidgetSync.schedule(this)
        acceptIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        acceptIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        refreshUI()
    }

    private fun acceptIntent(source: Intent?) {
        val uri = source?.data
        if (source?.action == Intent.ACTION_VIEW && uri?.scheme == "cppulse-widget" && uri.host == "pair") {
            val code = uri.getQueryParameter("code")
            source.data = null
            if (code != null && WidgetSync.isPairCode(code)) {
                confirmPairing(code)
            } else {
                status.text = "This connection link is invalid. Open CP Pulse Profile to try again."
            }
            return
        }
        val snapshot = when (source?.action) {
            Intent.ACTION_SEND -> {
                if (source.type?.startsWith("text/") != true) return
                source.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
                    ?: source.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
            }
            Intent.ACTION_VIEW -> {
                val uri = source.data
                if (uri?.scheme != "cppulse-widget" || uri.host != "import") return
                uri.getQueryParameter("snapshot")
            }
            else -> return
        }
        source.removeExtra(Intent.EXTRA_TEXT)
        source.data = null
        source.clipData = null
        status.text = WidgetStorage.acceptSharedText(this, snapshot)
        refreshUI()
    }

    private fun confirmPairing(code: String) {
        if (busy) return
        pairingDialog?.dismiss()
        pairingDialog = AlertDialog.Builder(this)
            .setTitle("Connect CP Pulse Widget?")
            .setMessage("Connect the CP Pulse account you just opened in Chrome. This allows the widget to refresh your streak, weekly goal and next contest.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Connect") { _, _ ->
                runWidgetAction("Connecting…") {
                    if (!WidgetSync.pair(applicationContext, code)) {
                        "Connection link expired. Make a new link in CP Pulse Profile."
                    } else {
                        when (WidgetSync.refresh(applicationContext)) {
                            WidgetSync.Result.UPDATED -> "Connected. Automatic updates are on."
                            WidgetSync.Result.OFFLINE -> "Connected. The widget will retry when online."
                            WidgetSync.Result.DISCONNECTED -> "Connection expired. Reconnect from Profile."
                        }
                    }
                }
            }
            .show()
    }

    private fun runWidgetAction(working: String, action: () -> String) {
        if (busy) return
        busy = true
        status.text = working
        refreshUI()
        Thread({
            val message = try {
                action()
            } catch (_: Exception) {
                "Could not reach CP Pulse. Check your connection and try again."
            }
            runOnUiThread {
                if (!isFinishing && !isDestroyed) {
                    busy = false
                    status.text = message
                    refreshUI()
                }
            }
        }, "CP Pulse widget action").start()
    }

    private fun refreshUI() {
        val connected = WidgetSync.connected(this)
        current.text = WidgetStorage.readableSummary(this)
        connection.text = if (connected) "Automatic updates on" else "Widget not connected"
        refreshButton.isEnabled = connected && !busy
        disconnectButton.isEnabled = connected && !busy
    }

    private fun createUI() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24.dp, 28.dp, 24.dp, 28.dp)
            setBackgroundColor(Color.rgb(11, 37, 70))
        }
        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)

        fun paragraph(text: String, size: Float, color: Int = Color.WHITE): TextView {
            return TextView(this).apply {
                this.text = text
                textSize = size
                setTextColor(color)
                setPadding(0, 0, 0, 20.dp)
                root.addView(this)
            }
        }
        paragraph("CP PULSE • WIDGET", 22f, Color.rgb(0, 229, 201))
        paragraph("Your streak & next contest on your home screen", 15f)
        connection = paragraph("", 16f, Color.rgb(0, 229, 201))
        current = paragraph("", 17f)
        status = paragraph("", 14f, Color.rgb(255, 205, 110))
        paragraph("1. Add CP Pulse Widget from your Android Home Screen → Widgets.\n" +
                  "2. In Chrome, open CP Pulse → Profile → Android Home-Screen Widget.\n" +
                  "3. Prepare the connection and open this app once to confirm. Android refreshes the widget in the background.", 14f)

        fun action(text: String, pressed: () -> Unit): Button = Button(this).apply {
            this.text = text
            setOnClickListener { pressed() }
            root.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        action("Open CP Pulse in Chrome") {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://cp-pulse-eta.vercel.app/#profile")))
        }
        refreshButton = action("Refresh now") {
            runWidgetAction("Refreshing…") {
                when (WidgetSync.refresh(applicationContext)) {
                    WidgetSync.Result.UPDATED -> "Widget updated."
                    WidgetSync.Result.OFFLINE -> "Couldn't refresh. Your last update is still available."
                    WidgetSync.Result.DISCONNECTED -> "Connection expired. Reconnect from Profile."
                }
            }
        }
        disconnectButton = action("Disconnect widget") {
            runWidgetAction("Disconnecting…") {
                if (WidgetSync.disconnect(applicationContext)) "Widget disconnected."
                else "Disconnected on this phone. To close the connection on the server, open CP Pulse Profile."
            }
        }
        paragraph("If Share doesn't list CP Pulse Widget, copy the widget data on the website and paste it below:", 13f)
        pasteBox = EditText(this).apply {
            hint = "Paste CP Pulse widget data"
            setHintTextColor(Color.LTGRAY)
            setTextColor(Color.WHITE)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 3
            gravity = Gravity.TOP
            root.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        Button(this).apply {
            text = "Sync pasted data"
            setOnClickListener {
                status.text = WidgetStorage.acceptSharedText(this@MainActivity, pasteBox.text.toString())
                pasteBox.text.clear()
                refreshUI()
            }
            root.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        refreshUI()
    }

    private val Int.dp: Int get() = (this * resources.displayMetrics.density).toInt()
}
