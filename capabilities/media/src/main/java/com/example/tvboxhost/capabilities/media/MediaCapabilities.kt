package com.example.tvboxhost.capabilities.media

import android.Manifest
import android.app.AlertDialog
import com.example.tvboxhost.capabilities.fitRuntimeWindow
import android.content.pm.PackageManager
import android.net.Uri
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import com.example.tvboxhost.capabilities.RuntimeWebOrigins
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.example.tvboxhost.capabilities.CapabilityDescriptor
import java.util.ArrayDeque

/** Install the document APIs and mediate WebView capture requests on the UI thread. */
class MediaCapabilities(private val host: ComponentActivity, private val web: WebView) : WebChromeClient() {
    private val permissions = mapOf(
        PermissionRequest.RESOURCE_VIDEO_CAPTURE to Manifest.permission.CAMERA,
        PermissionRequest.RESOURCE_AUDIO_CAPTURE to Manifest.permission.RECORD_AUDIO,
    )
    private val queued = ArrayDeque<PermissionRequest>()
    private var current: PermissionRequest? = null
    private var dialog: AlertDialog? = null
    private var systemRequest: PermissionRequest? = null
    private val launcher = host.registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val requested = systemRequest
        systemRequest = null
        if (requested != null && requested === current) finish(requested, allow = true)
        else showNext()
    }

    var pageUsedCapture = false
        private set
    val descriptors: List<CapabilityDescriptor>

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            val script = host.assets.open("tvbox-media.js").bufferedReader().use { it.readText() }
            WebViewCompat.addDocumentStartJavaScript(web, script, RuntimeWebOrigins.bridgeOrigins)
            web.webChromeClient = this
            descriptors = listOf(
                CapabilityDescriptor("media.camera", 1, "TVBoxCamera"),
                CapabilityDescriptor("media.microphone", 1, "TVBoxMicrophone"),
                CapabilityDescriptor("media.speaker", 1, "TVBoxSpeaker"),
            )
        } else descriptors = emptyList()
    }

    private fun allowed(request: PermissionRequest): Boolean {
        val page = web.url?.let(Uri::parse) ?: return false
        return web.isShown && host.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) &&
            RuntimeWebOrigins.isRuntimePage(page) && (page.path == "/" || page.path.orEmpty().startsWith("/apps/")) &&
            page.scheme == request.origin.scheme && page.encodedAuthority == request.origin.encodedAuthority &&
            request.resources.isNotEmpty() && request.resources.all { it in permissions }
    }

    override fun onPermissionRequest(request: PermissionRequest) {
        if (!allowed(request)) {
            request.deny()
            return
        }
        queued.addLast(request)
        showNext()
    }

    private fun showNext() {
        if (current != null || systemRequest != null) return
        val request = queued.pollFirst() ?: return
        current = request
        if (!allowed(request)) {
            finish(request, allow = false)
            return
        }
        val labels = request.resources.map {
            if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) "摄像头" else "麦克风"
        }.joinToString("和")
        dialog = AlertDialog.Builder(host)
            .setTitle("允许当前应用使用${labels}？")
            .setNegativeButton("拒绝") { _, _ -> finish(request, allow = false) }
            .setOnCancelListener { finish(request, allow = false) }
            .setPositiveButton("允许") { _, _ ->
                if (current !== request) return@setPositiveButton
                val missing = request.resources.map { permissions.getValue(it) }
                    .filter { host.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
                if (!allowed(request) || missing.isEmpty()) {
                    finish(request, allow = true)
                } else {
                    systemRequest = request
                    launcher.launch(missing.toTypedArray())
                }
            }.show().fitRuntimeWindow()
    }

    private fun finish(request: PermissionRequest, allow: Boolean) {
        if (request !== current) return
        current = null
        dialog?.dismiss()
        dialog = null
        if (allow && allowed(request) && request.resources.all {
                host.checkSelfPermission(permissions.getValue(it)) == PackageManager.PERMISSION_GRANTED
            }) {
            pageUsedCapture = true
            request.grant(request.resources.filter { it in permissions }.toTypedArray())
        } else request.deny()
        showNext()
    }

    override fun onPermissionRequestCanceled(request: PermissionRequest) {
        queued.remove(request)
        if (current !== request) return
        current = null
        dialog?.dismiss()
        dialog = null
        showNext()
    }

    fun pageChanged() {
        pageUsedCapture = false
        val pending = queued.toMutableList()
        current?.let { pending.add(it) }
        queued.clear()
        current = null
        dialog?.dismiss()
        dialog = null
        pending.forEach { it.deny() }
    }
}
