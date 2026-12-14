package com.example.tvboxhost.capabilities.vision

import android.content.Context
import android.util.Log
import android.util.Range
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalSessionConfig
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.SessionConfig
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import java.util.concurrent.Executors

/**
 * Owns only the analysis use case it binds. The caller handles authorization
 * and must close the session on the main thread when the document leaves.
 */
class VisionCamera(private val analyzer: LandmarkAnalyzer) : AutoCloseable {
    private val worker = Executors.newSingleThreadExecutor()
    private var frames: ImageAnalysis? = null
    private var unbind: (() -> Unit)? = null
    private var closed = false
    private var started = false

    fun start(
        context: Context, owner: LifecycleOwner, rotation: Int,
        onStarted: () -> Unit, onFailure: (Exception) -> Unit,
    ) {
        check(!closed && !started)
        started = true
        val ready = ProcessCameraProvider.getInstance(context)
        ready.addListener({
            if (closed) return@addListener
            try {
                val stream = ImageAnalysis.Builder()
                    .setTargetRotation(rotation)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                frames = stream
                stream.setAnalyzer(worker, analyzer)
                unbind = bind(ready.get(), owner, stream)
                onStarted()
            } catch (error: Exception) {
                close()
                onFailure(error)
            }
        }, ContextCompat.getMainExecutor(context))
    }

    @OptIn(ExperimentalSessionConfig::class)
    private fun bind(
        cameras: ProcessCameraProvider, owner: LifecycleOwner, stream: ImageAnalysis,
    ): () -> Unit {
        val selector = CameraSelector.Builder().build()
        val fixed = Range(30, 30)
        val streams = listOf(stream)
        try {
            val info = cameras.getCameraInfo(selector)
            if (fixed in info.getSupportedFrameRateRanges(SessionConfig(streams))) {
                val config = SessionConfig(streams, frameRateRange = fixed)
                cameras.bindToLifecycle(owner, selector, config)
                return { cameras.unbind(config) }
            }
        } catch (error: RuntimeException) {
            Log.w("VisionCamera", "Fixed frame rate unavailable, using default", error)
        }
        cameras.bindToLifecycle(owner, selector, stream)
        return { cameras.unbind(stream) }
    }

    override fun close() {
        if (closed) return
        closed = true
        try {
            frames?.clearAnalyzer()
            unbind?.invoke()
        } finally {
            unbind = null
            frames = null
            // Drain the in-flight frame before releasing GPU resources on their owner thread.
            worker.execute { analyzer.close() }
            worker.shutdown()
        }
    }
}
