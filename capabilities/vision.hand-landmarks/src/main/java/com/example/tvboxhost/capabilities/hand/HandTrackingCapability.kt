package com.example.tvboxhost.capabilities.hand

import android.Manifest
import android.content.pm.PackageManager
import android.os.SystemClock
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.doOnLayout
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.example.tvboxhost.capabilities.CapabilityPreview
import com.example.tvboxhost.capabilities.CapabilityDescriptor
import com.example.tvboxhost.capabilities.RuntimeCapability
import com.example.tvboxhost.capabilities.RuntimeWebOrigins
import com.example.tvboxhost.capabilities.vision.VisionCamera
import org.json.JSONArray
import org.json.JSONObject

/** One foreground document at a time. Camera access starts at the native button. */
class HandTrackingCapability(
    private val host: AppCompatActivity,
    private val web: WebView,
    controls: ViewGroup,
) : RuntimeCapability {
    override val descriptor = CapabilityDescriptor("vision.hand-landmarks", 1, "TVBoxHand")
    // Share the one user-authorized stream. Helpers only process frames passed by the page.
    override val documentCapabilities = buildList {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return@buildList

        for ((name, bridge) in listOf(
            "hand-pointer" to "TVBoxHandPointer",
            "hand-gestures" to "TVBoxHandGestures",
            "hand-motion" to "TVBoxHandMotion",
        )) {
            val script = host.assets.open("tvbox-$name.js").bufferedReader().use { it.readText() }
            WebViewCompat.addDocumentStartJavaScript(web, script, RuntimeWebOrigins.bridgeOrigins)
            add(CapabilityDescriptor("vision.$name", 1, bridge))
        }
    }
    override val preview = CapabilityPreview(R.string.hand_title, HandPreviewActivity::class.java)
    private val toggle = host.layoutInflater.inflate(R.layout.hand_control, controls, false) as Button
    private val cameraPermission = host.activityResultRegistry.register(
        "tvbox.capability.vision.hand-landmarks.camera", host, ActivityResultContracts.RequestPermission(),
        ::onPermissionResult,
    )
    private val main = ContextCompat.getMainExecutor(host)
    private var reply: JavaScriptReplyProxy? = null
    private var session = 0L
    private var permissionSession: Long? = null
    private var running = false
    private var camera: VisionCamera? = null

    init {
        controls.addView(toggle)
        toggle.nextFocusDownId = web.id
        toggle.setOnClickListener {
            when {
                running -> reset()
                reply == null || permissionSession != null -> Unit
                ContextCompat.checkSelfPermission(host, Manifest.permission.CAMERA) ==
                    PackageManager.PERMISSION_GRANTED -> startCamera()
                else -> {
                    permissionSession = session
                    cameraPermission.launch(Manifest.permission.CAMERA)
                }
            }
        }
    }

    override fun onCommand(command: String, sender: JavaScriptReplyProxy) {
        when (command) {
            "start" -> if (reply == null) {
                reply = sender
                toggle.setText(R.string.hand_enable)
                toggle.visibility = View.VISIBLE
                toggle.doOnLayout {
                    if (!toggle.isInTouchMode) focusPendingConsent()
                }
                status("awaiting")
            }
            "stop" -> if (sender === reply) reset()
        }
    }

    fun focusPendingConsent(): Boolean =
        reply != null && !running && permissionSession == null && toggle.isShown && toggle.requestFocus()

    private fun onPermissionResult(granted: Boolean) {
        val requested = permissionSession
        permissionSession = null
        if (requested != session || reply == null || !web.isShown) return
        if (granted) startCamera() else reset("denied")
    }

    private fun startCamera() {
        val current = session
        running = true
        toggle.setText(R.string.hand_disable)
        if (toggle.hasFocus()) web.requestFocus()
        val tracker = HandAnalyzer(host.applicationContext, previewCoordinates = false) { xy ->
            // Preserve every completed motion segment, but never publish after a stop.
            val message = xy?.let { frameMessage(it, SystemClock.elapsedRealtime()) }
            main.execute {
                if (session == current) {
                    if (message == null) reset("unavailable") else reply?.postMessage(message)
                }
            }
        }
        fun unavailable(error: Exception) {
            if (session != current) return
            Log.e("WebHandTracking", "Could not start camera analysis", error)
            reset("unavailable")
        }
        val stream = VisionCamera(tracker)
        camera = stream
        try {
            stream.start(host, host, web.display.rotation, onStarted = {
                if (session == current) status("started")
            }, onFailure = ::unavailable)
        } catch (error: Exception) {
            unavailable(error)
        }
    }

    private fun frameMessage(xy: FloatArray, time: Long): String {
        val points = JSONArray()
        for (i in xy.indices step 2) {
            points.put(JSONArray().put(xy[i].toDouble().coerceIn(0.0, 1.0))
                .put(xy[i + 1].toDouble().coerceIn(0.0, 1.0)))
        }
        return JSONObject().put("type", "frame").put("points", points)
            .put("timeMs", time).toString()
    }

    private fun status(state: String) {
        // Previously generated apps read "status"; new apps use the canonical "state" field.
        val message = JSONObject().put("type", "status").put("state", state).put("status", state)
        reply?.postMessage(message.toString())
    }

    override fun reset() = reset("stopped")

    private fun reset(state: String) {
        session++
        status(state)
        reply = null
        running = false
        if (toggle.hasFocus() && web.isShown) web.requestFocus()
        toggle.visibility = View.GONE
        camera?.close()
        camera = null
    }
}
