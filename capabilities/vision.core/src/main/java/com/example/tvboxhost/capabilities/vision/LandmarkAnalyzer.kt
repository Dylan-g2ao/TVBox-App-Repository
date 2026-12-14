package com.example.tvboxhost.capabilities.vision

import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.RectF
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy

/** Coordinates use upright, unmirrored image space. Empty means the target left the frame. */
data class Landmarks(val xy: FloatArray, val confidence: FloatArray? = null) {
    init {
        require(xy.size % 2 == 0 && (confidence == null || confidence.size == xy.size / 2))
    }
}

interface LandmarkDetector : AutoCloseable {
    val backend: VisionBackend
    /** The image belongs to this call only. */
    fun detect(upright: Bitmap, timestampMs: Long): Landmarks
}

/** Shared by a standalone preview (view coordinates) and a web capability (image coordinates). */
open class LandmarkAnalyzer(
    private val detector: LandmarkDetector,
    private val previewCoordinates: Boolean,
    private val timingTag: String,
    private val onResult: (Landmarks?) -> Unit,
) : ImageAnalysis.Analyzer, AutoCloseable {
    @Volatile private var sensorToView: Matrix? = null
    private var ended = false
    private var lastTimestamp = Long.MIN_VALUE
    private var windowStart = 0L
    private var frames = 0
    private var tracked = 0
    private var convertMs = 0L
    private var inferenceMs = 0L
    private var lastBackend: VisionBackend? = null

    override fun getTargetCoordinateSystem() = if (previewCoordinates) {
        ImageAnalysis.COORDINATE_SYSTEM_VIEW_REFERENCED
    } else ImageAnalysis.COORDINATE_SYSTEM_ORIGINAL

    override fun updateTransform(matrix: Matrix?) {
        sensorToView = matrix?.let { Matrix(it) }
    }

    override fun analyze(image: ImageProxy) {
        var raw: Bitmap? = null
        var upright: Bitmap? = null
        try {
            if (ended) return
            val view = sensorToView
            if (previewCoordinates && view == null) return
            val stamp = image.imageInfo.timestamp / 1_000_000L
            if (stamp <= lastTimestamp) return
            lastTimestamp = stamp
            val start = SystemClock.elapsedRealtime()
            val bitmap = image.toBitmap()
            raw = bitmap
            val degrees = image.imageInfo.rotationDegrees
            val rotation = if (degrees == 0) null else Matrix().apply { setRotate(degrees.toFloat()) }
            val input = if (rotation == null) bitmap else
                Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, rotation, false)
            upright = input
            val transform = if (previewCoordinates) {
                val sensorToImage = Matrix(image.imageInfo.sensorToBufferTransformMatrix)
                if (rotation != null) {
                    val bounds = RectF(0f, 0f, bitmap.width.toFloat(), bitmap.height.toFloat())
                    rotation.mapRect(bounds)
                    rotation.postTranslate(-bounds.left, -bounds.top)
                    sensorToImage.postConcat(rotation)
                }
                val toView = Matrix()
                if (view == null || !sensorToImage.invert(toView)) return
                toView.preScale(input.width.toFloat(), input.height.toFloat())
                toView.postConcat(view)
                toView
            } else null
            val converted = SystemClock.elapsedRealtime()
            val points = detector.detect(input, stamp)
            recordTiming(start, converted, points.xy.isNotEmpty())
            if (points.xy.isNotEmpty()) transform?.mapPoints(points.xy)
            onResult(points)
        } catch (error: Exception) {
            fail(error)
        } catch (error: LinkageError) {
            fail(error)
        } finally {
            if (upright !== raw && upright?.isRecycled == false) upright.recycle()
            if (raw?.isRecycled == false) raw.recycle()
            image.close()
        }
    }

    private fun recordTiming(start: Long, converted: Long, hasTarget: Boolean) {
        val end = SystemClock.elapsedRealtime()
        val backend = detector.backend
        // Drop warmup and keep samples from different execution paths separate.
        if (lastBackend != backend) {
            Log.d(timingTag, "Started backend=$backend")
            lastBackend = backend
            resetTiming(end)
            return
        }
        frames++
        if (hasTarget) tracked++
        convertMs += converted - start
        inferenceMs += end - converted
        val elapsed = end - windowStart
        if (elapsed < 4000L) return
        Log.d(timingTag, "backend=$backend frames=$frames tracked=$tracked elapsedMs=$elapsed " +
            "convertMs=${convertMs / frames} inferenceMs=${inferenceMs / frames}")
        resetTiming(end)
    }

    private fun resetTiming(start: Long) {
        frames = 0
        tracked = 0
        convertMs = 0L
        inferenceMs = 0L
        windowStart = start
    }

    private fun fail(error: Throwable) {
        Log.e(timingTag, "Landmark analysis failed", error)
        ended = true
        onResult(null)
    }

    override fun close() {
        ended = true
        detector.close()
    }
}
