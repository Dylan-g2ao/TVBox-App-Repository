package com.example.tvboxhost.capabilities.hand

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import java.util.concurrent.Executors

class HandPreviewActivity : AppCompatActivity() {
    private lateinit var status: TextView
    private lateinit var overlay: HandOverlay
    private var controller: LifecycleCameraController? = null
    private val inference = Executors.newSingleThreadExecutor()
    private var analyzer: HandAnalyzer? = null

    private val askPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startPreview() else status.setText(R.string.hand_permission)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_hand_preview)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(R.id.handScreen)) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        status = findViewById(R.id.handStatus)
        overlay = findViewById(R.id.handOverlay)
        findViewById<Button>(R.id.handBack).setOnClickListener { finish() }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startPreview()
        } else if (savedInstanceState == null) {
            askPermission.launch(Manifest.permission.CAMERA)
        } else {
            status.setText(R.string.hand_permission)
        }
    }

    private fun startPreview() {
        if (controller != null) return
        val camera = LifecycleCameraController(this)
        controller = camera
        val main = ContextCompat.getMainExecutor(this)
        val ready = camera.initializationFuture
        ready.addListener({
            if (isFinishing || isDestroyed) return@addListener
            try {
                ready.get()
                // Prefer the emulator's mapped rear webcam. A USB-only box may have no rear-facing lens.
                val selector = listOf(CameraSelector.DEFAULT_BACK_CAMERA, CameraSelector.Builder().build())
                    .firstOrNull { camera.hasCamera(it) }
                if (selector == null) {
                    status.setText(R.string.hand_no_camera)
                    return@addListener
                }
                camera.cameraSelector = selector
                camera.setEnabledUseCases(CameraController.IMAGE_ANALYSIS)
                camera.setImageAnalysisOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                val preview = findViewById<PreviewView>(R.id.handPreview)
                preview.scaleType = PreviewView.ScaleType.FIT_CENTER
                preview.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                val handAnalyzer = HandAnalyzer(applicationContext) { points ->
                    main.execute {
                        if (isFinishing || !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) return@execute
                        overlay.show(points)
                        status.setText(when {
                            points == null -> R.string.hand_error
                            points.isEmpty() -> R.string.hand_waiting
                            else -> R.string.hand_tracking
                        })
                    }
                }
                analyzer = handAnalyzer
                camera.setImageAnalysisAnalyzer(inference, handAnalyzer)
                preview.controller = camera
                camera.bindToLifecycle(this)
            } catch (error: Exception) {
                Log.e("HandPreview", "Could not start hand preview", error)
                status.setText(R.string.hand_camera_error)
            }
        }, main)
    }

    override fun onDestroy() {
        controller?.clearImageAnalysisAnalyzer()
        controller?.unbind()
        inference.execute { analyzer?.close() }
        inference.shutdown()
        super.onDestroy()
    }
}
