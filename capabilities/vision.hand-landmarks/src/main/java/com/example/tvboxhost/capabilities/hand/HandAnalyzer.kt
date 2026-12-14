package com.example.tvboxhost.capabilities.hand

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import android.util.Log
import com.example.tvboxhost.capabilities.vision.LandmarkAnalyzer
import com.example.tvboxhost.capabilities.vision.LandmarkDetector
import com.example.tvboxhost.capabilities.vision.Landmarks
import com.example.tvboxhost.capabilities.vision.VisionBackend
import com.example.tvboxhost.capabilities.vision.VisionEngine
import com.example.tvboxhost.capabilities.vision.VisionModel
import com.google.mediapipe.framework.image.BitmapExtractor
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.MPImage
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.handlandmarker.NamedHandOptions

internal class HandAnalyzer(
    context: Context,
    previewCoordinates: Boolean = true,
    onResult: (FloatArray?) -> Unit,
) : LandmarkAnalyzer(HandDetector(context), previewCoordinates, "HandTiming", { onResult(it?.xy) })

private class HandDetector(context: Context) : LandmarkDetector {
    private val engine = VisionEngine<MPImage, Landmarks>(
        backends = buildList {
            val graphics = context.getSystemService(ActivityManager::class.java)
                ?.deviceConfigurationInfo?.reqGlEsVersion ?: 0
            if (graphics >= 0x30001) {
                // This split is specific to the Amlogic driver tested on the X5.
                if (Build.VERSION.SDK_INT >= 31 && Build.SOC_MODEL == "AMLS905X5" &&
                    Build.MODEL == "98G01MSL") add(VisionBackend.HYBRID)
                add(VisionBackend.GPU)
            }
            add(VisionBackend.CPU)
        },
        create = { HandModel(context, it) },
        onFallback = { backend, error -> Log.w("HandTiming", "Failed backend=$backend", error) },
    )
    override val backend get() = engine.backend

    override fun detect(upright: Bitmap, timestampMs: Long): Landmarks {
        val input = BitmapImageBuilder(upright).build()
        return try {
            engine.infer(input, timestampMs)
        } finally {
            input.close()
        }
    }

    override fun close() = engine.close()
}

/** A single MediaPipe VIDEO graph retains the subject's region between frames. */
private class HandModel(context: Context, backend: VisionBackend) : VisionModel<MPImage, Landmarks> {
    private val tracker: HandLandmarker
    private val search = if (backend == VisionBackend.HYBRID) HandSearch() else null

    init {
        val base = BaseOptions.builder()
        when (backend) {
            VisionBackend.HYBRID -> base.setModelAssetBuffer(
                HybridHandModel.load(context.assets, context.assets)
            )
            VisionBackend.GPU -> base.setModelAssetPath("hand_landmarker.task").setDelegate(Delegate.GPU)
            VisionBackend.CPU -> base.setModelAssetPath("hand_landmarker.task").setDelegate(Delegate.CPU)
        }
        val options = HandLandmarker.HandLandmarkerOptions.builder()
            .setBaseOptions(base.build())
            .setNumHands(1)
            .setRunningMode(RunningMode.VIDEO)
            .build()
        // The X5 driver decides how to partition the two quantized graphs.
        val selected = if (backend == VisionBackend.HYBRID) NamedHandOptions.forAdla(options) else options
        tracker = HandLandmarker.createFromOptions(context, selected)
    }

    override fun infer(input: MPImage, timestampMs: Long): Landmarks {
        val recovery = search ?: return Landmarks(detect(input, timestampMs))
        val points = recovery.detect(input.width, input.height, timestampMs) { crop, stamp ->
            if (crop == null) {
                detect(input, stamp)
            } else {
                val source = BitmapExtractor.extract(input)
                val roi = Bitmap.createBitmap(source, crop.x, crop.y, crop.width, crop.height)
                BitmapImageBuilder(roi).build().use { detect(it, stamp) }
            }
        }
        return Landmarks(points)
    }

    private fun detect(input: MPImage, timestampMs: Long): FloatArray {
        val hand = tracker.detectForVideo(input, timestampMs).landmarks().firstOrNull()
            ?: return FloatArray(0)
        check(hand.size == 21) { "Invalid hand landmark count" }
        val xy = FloatArray(42)
        hand.forEachIndexed { i, p ->
            check(p.x().isFinite() && p.y().isFinite()) { "Invalid landmark coordinates" }
            xy[i * 2] = p.x()
            xy[i * 2 + 1] = p.y()
        }
        return xy
    }

    override fun close() = tracker.close()
}
