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
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.webkit.JavaScriptReplyProxy
import com.example.tvboxhost.capabilities.CapabilityDescriptor
import com.example.tvboxhost.capabilities.CapabilityPreview
import com.example.tvboxhost.capabilities.RuntimeCapability
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** One foreground document at a time. Camera access starts at the native button. */
class HandTrackingCapability(
    private val host: AppCompatActivity,
    private val web: WebView,
    controls: ViewGroup,
) : RuntimeCapability {
    override val descriptor = CapabilityDescriptor("vision.hand-landmarks", 1, "TVBoxHand")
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
    private var provider: ProcessCameraProvider? = null
    private var useCase: ImageAnalysis? = null
    private var analyzer: HandAnalyzer? = null
    private var worker: ExecutorService? = null

    init {
        controls.addView(toggle)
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
                toggle.requestFocus()
                status("awaiting")
            }
            "stop" -> if (sender === reply) reset()
        }
    }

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
        val ready = ProcessCameraProvider.getInstance(host)
        ready.addListener({
            if (session != current) return@addListener
            try {
                val cameras = ready.get()
                val selector = if (cameras.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) {
                    CameraSelector.DEFAULT_BACK_CAMERA
                } else CameraSelector.Builder().build()
                val frames = ImageAnalysis.Builder()
                    .setTargetRotation(web.display.rotation)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                val executor = Executors.newSingleThreadExecutor()
                val tracker = HandAnalyzer(host.applicationContext, previewCoordinates = false) { xy ->
                    val time = SystemClock.elapsedRealtime()
                    main.execute {
                        if (session == current) {
                            if (xy == null) reset("unavailable") else sendFrame(xy, time)
                        }
                    }
                }
                provider = cameras
                useCase = frames
                worker = executor
                analyzer = tracker
                frames.setAnalyzer(executor, tracker)
                cameras.bindToLifecycle(host, selector, frames)
                status("started")
            } catch (error: Exception) {
                Log.e("WebHandTracking", "Could not start camera analysis", error)
                reset("unavailable")
            }
        }, main)
    }

    private fun sendFrame(xy: FloatArray, time: Long) {
        val points = JSONArray()
        for (i in xy.indices step 2) {
            points.put(JSONArray().put(xy[i].toDouble().coerceIn(0.0, 1.0))
                .put(xy[i + 1].toDouble().coerceIn(0.0, 1.0)))
        }
        reply?.postMessage(JSONObject().put("type", "frame").put("points", points)
            .put("timeMs", time).toString())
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
        toggle.visibility = View.GONE
        useCase?.let { frames ->
            frames.clearAnalyzer()
            provider?.unbind(frames)
        }
        val tracker = analyzer
        worker?.execute { tracker?.close() }
        worker?.shutdown()
        worker = null
        analyzer = null
        provider = null
        useCase = null
    }
}
