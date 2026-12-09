package com.example.tvboxhost.capabilities.fitness

import android.graphics.Bitmap
import android.util.Log
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.example.tvboxhost.capabilities.CapabilityDescriptor
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseDetector
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Analyze the page's existing preview so pose tracking never opens a second camera. */
class FitnessCapabilities(private val web: WebView, private val lifecycle: Lifecycle) {
    val descriptors = buildList {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return@buildList
        val origins = setOf("https://${WebViewAssetLoader.DEFAULT_DOMAIN}")
        val script = web.context.assets.open("tvbox-fitness.js").bufferedReader().use { it.readText() }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)) {
            WebViewCompat.addWebMessageListener(web, "TVBoxPoseChannel", origins) { _, message, _, top, sender ->
                if (!top) return@addWebMessageListener
                when (message.type) {
                    WebMessageCompat.TYPE_ARRAY_BUFFER -> detect(message.arrayBuffer, sender)
                    WebMessageCompat.TYPE_STRING -> if (message.data == "stop") reset()
                }
            }
            add(CapabilityDescriptor("vision.pose-landmarks", 1, "TVBoxPose"))
        }
        WebViewCompat.addDocumentStartJavaScript(web, script, origins)
        add(CapabilityDescriptor("workout.timer", 1, "TVBoxTimer"))
        add(CapabilityDescriptor("workout.repetitions", 1, "TVBoxReps"))
    }

    private var detector: PoseDetector? = null
    private var pending: JavaScriptReplyProxy? = null
    private var processing = false
    private var requestId = 0
    private var generation = 0L

    private fun detect(bytes: ByteArray, sender: JavaScriptReplyProxy) {
        if (bytes.size < 12) return
        val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val id = buffer.int
        val width = buffer.int
        val height = buffer.int
        fun reject(reason: String) = sender.postMessage(JSONObject().put("id", id).put("error", reason).toString())
        if (!web.isShown || !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) return reject("inactive")
        if (width !in 1..480 || height !in 1..480 || buffer.remaining() != width * height * 4) return reject("invalid-frame")
        if (processing) return reject("busy")
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val current = generation
        try {
            bitmap.copyPixelsFromBuffer(buffer)
            val tracker = detector ?: PoseDetection.getClient(
                PoseDetectorOptions.Builder().setDetectorMode(PoseDetectorOptions.STREAM_MODE).build()
            ).also { detector = it }
            pending = sender
            processing = true
            requestId = id
            tracker.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener { task ->
                bitmap.recycle()
                processing = false
                if (generation != current) {
                    tracker.close()
                    return@addOnCompleteListener
                }
                pending = null
                if (task.isSuccessful) {
                    val points = coordinates(task.result, width, height)
                    sender.postMessage(JSONObject().put("id", id).put("points", points).toString())
                } else {
                    Log.w("TVBoxPose", "Pose inference failed", task.exception)
                    reset()
                    reject("unavailable")
                }
            }
        } catch (e: RuntimeException) {
            bitmap.recycle()
            processing = false
            pending = null
            reset()
            Log.w("TVBoxPose", "Cannot process frame", e)
            reject("unavailable")
        }
    }

    private fun coordinates(pose: Pose, width: Int, height: Int): JSONArray {
        val points = JSONArray()
        for (index in 0 until 33) {
            val point = pose.getPoseLandmark(index) ?: return JSONArray()
            val x = point.position.x / width
            val y = point.position.y / height
            val score = point.inFrameLikelihood
            if (!x.isFinite() || !y.isFinite() || !score.isFinite()) return JSONArray()
            points.put(JSONArray().put(x.toDouble()).put(y.toDouble()).put(score.toDouble()))
        }
        return points
    }

    fun reset() {
        generation++
        val sender = pending
        if (sender == null) detector?.close()
        else sender.postMessage(JSONObject().put("id", requestId).put("error", "stopped").toString())
        // An in-flight task owns its detector until it finishes.
        pending = null
        detector = null
    }
}
