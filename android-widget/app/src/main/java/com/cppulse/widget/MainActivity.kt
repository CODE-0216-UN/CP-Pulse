package com.cppulse.widget

import android.app.Activity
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

/** Companion application. Auth stays in the browser: this app has NO network or login permissions. */
class MainActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var current: TextView
    private lateinit var pasteBox: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createUI()
        acceptIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        acceptIntent(intent)
    }

    private fun acceptIntent(source: Intent?) {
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

    private fun refreshUI() { current.text = WidgetStorage.readableSummary(this) }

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
        current = paragraph("", 17f)
        refreshUI()
        status = paragraph("", 14f, Color.rgb(255, 205, 110))
        paragraph("1. In Android, long-press an empty home-screen area → Widgets → CP Pulse Widget.\n" +
                  "2. In Chrome, sign in to CP Pulse → Profile → Prepare Widget Data.\n" +
                  "3. Tap Update Android Widget. You can also share the data to this app.\n" +
                  "4. Repeat to refresh your streak and upcoming contest.", 14f)

        Button(this).apply {
            text = "Open CP Pulse in browser"
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://cp-pulse-eta.vercel.app/#profile")))
            }
            root.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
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
        paragraph("Privacy: No Firebase login, password, token or user ID is stored in this companion. Only the summary you choose to share is saved locally on your phone.", 12f, Color.LTGRAY)
    }

    private val Int.dp: Int get() = (this * resources.displayMetrics.density).toInt()
}
