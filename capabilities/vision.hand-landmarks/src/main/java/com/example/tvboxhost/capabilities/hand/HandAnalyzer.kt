package com.example.tvboxhost.capabilities.hand

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.RectF
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker

/** Emits PreviewView pixels for the overlay, or upright normalized image coordinates for web apps. */
internal class HandAnalyzer(
    private val context: Context,
    private val previewCoordinates: Boolean = true,
    private val onResult: (FloatArray?) -> Unit
) : ImageAnalysis.Analyzer {
    @Volatile private var sensorToView: Matrix? = null
    private var detector: HandLandmarker? = null
    private var failed = false

    override fun getTargetCoordinateSystem() = if (previewCoordinates) {
        ImageAnalysis.COORDINATE_SYSTEM_VIEW_REFERENCED
    } else ImageAnalysis.COORDINATE_SYSTEM_ORIGINAL

    override fun updateTransform(matrix: Matrix?) {
        sensorToView = matrix?.let { Matrix(it) }
    }

    override fun analyze(image: ImageProxy) {
        try {
            if (failed) return
            val viewTransform = sensorToView
            if (previewCoordinates && viewTransform == null) return
            val tracker = detector ?: createDetector().also { detector = it }
            val raw = image.toBitmap()
            val rotation = Matrix().apply { setRotate(image.imageInfo.rotationDegrees.toFloat()) }
            val upright = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, rotation, false)
            val imageBounds = RectF(0f, 0f, raw.width.toFloat(), raw.height.toFloat())
            // createBitmap translates the rotated bounds to the origin.
            rotation.mapRect(imageBounds)
            rotation.postTranslate(-imageBounds.left, -imageBounds.top)

            val input = BitmapImageBuilder(upright).build()
            try {
                val result = tracker.detectForVideo(input, image.imageInfo.timestamp / 1_000_000L)
                val hand = result.landmarks().firstOrNull().orEmpty()
                val xy = FloatArray(hand.size * 2)
                hand.forEachIndexed { i, point ->
                    xy[i * 2] = point.x()
                    xy[i * 2 + 1] = point.y()
                }
                if (!previewCoordinates) {
                    onResult(xy)
                    return
                }
                val sensorToUpright = Matrix(image.imageInfo.sensorToBufferTransformMatrix)
                sensorToUpright.postConcat(rotation)
                val uprightToView = Matrix()
                if (viewTransform == null || !sensorToUpright.invert(uprightToView)) return
                uprightToView.preScale(upright.width.toFloat(), upright.height.toFloat())
                uprightToView.postConcat(viewTransform)
                uprightToView.mapPoints(xy)
                onResult(xy)
            } finally {
                input.close()
                if (raw !== upright) raw.recycle()
            }
        } catch (error: RuntimeException) {
            reportError(error)
        } catch (error: LinkageError) {
            reportError(error)
        } finally {
            image.close()
        }
    }

    private fun createDetector(): HandLandmarker {
        val options = HandLandmarker.HandLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task").build())
            .setNumHands(1)
            .setRunningMode(RunningMode.VIDEO)
            .build()
        return HandLandmarker.createFromOptions(context, options)
    }

    private fun reportError(error: Throwable) {
        Log.e("HandPreview", "Hand landmark detection failed", error)
        failed = true
        onResult(null)
    }

    fun close() {
        detector?.close()
    }
}
