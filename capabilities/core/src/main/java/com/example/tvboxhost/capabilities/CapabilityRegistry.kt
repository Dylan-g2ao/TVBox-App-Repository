package com.example.tvboxhost.capabilities

import android.app.Activity
import android.webkit.WebView
import androidx.annotation.StringRes
import androidx.lifecycle.Lifecycle
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

/** A version is the major version of the HTML-facing contract. */
data class CapabilityDescriptor(val id: String, val version: Int, val bridge: String)

data class CapabilityPreview(@param:StringRes val title: Int, val activity: Class<out Activity>)

interface RuntimeCapability {
    val descriptor: CapabilityDescriptor
    /** Document-only helpers backed by this bridge, installed on this WebView. */
    val documentCapabilities: List<CapabilityDescriptor> get() = emptyList()
    val preview: CapabilityPreview? get() = null
    fun onCommand(command: String, sender: JavaScriptReplyProxy)
    fun reset()
}

class CapabilityRegistry(
    web: WebView,
    lifecycle: Lifecycle,
    private val capabilities: List<RuntimeCapability>,
    documentCapabilities: List<CapabilityDescriptor> = emptyList(),
) {
    private val descriptors = capabilities.map { it.descriptor } +
        capabilities.flatMap { it.documentCapabilities } + documentCapabilities
    private val supportsBridge = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)

    init {
        val catalogBridge = "TVBoxCapabilities"
        require(descriptors.map { it.id }.distinct().size == descriptors.size) { "Duplicate capability ID" }
        val bridges = descriptors.map { it.bridge } + catalogBridge
        require(bridges.distinct().size == bridges.size) { "Duplicate WebView bridge" }

        if (supportsBridge) {
            fun register(name: String, handler: (String, JavaScriptReplyProxy) -> Unit) {
                WebViewCompat.addWebMessageListener(web, name, RuntimeWebOrigins.bridgeOrigins) { _, message, _, mainFrame, sender ->
                    if (mainFrame && message.type == WebMessageCompat.TYPE_STRING && web.isShown &&
                        lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                        message.data?.let { handler(it, sender) }
                    }
                }
            }
            val catalog = JSONArray()
            for (spec in descriptors) {
                catalog.put(JSONObject().put("id", spec.id).put("version", spec.version).put("bridge", spec.bridge))
            }
            capabilities.forEach { register(it.descriptor.bridge, it::onCommand) }
            val listing = JSONObject().put("type", "capabilities").put("capabilities", catalog).toString()
            register(catalogBridge) { command, sender ->
                if (command == "list") sender.postMessage(listing)
            }
        }
    }

    /** Advertise the same capabilities that this WebView can expose to generated apps. */
    fun versions(): JSONObject = JSONObject().apply {
        if (supportsBridge) descriptors.forEach { put(it.id, it.version) }
    }

    fun reset() = capabilities.forEach { it.reset() }
}
