package com.example.tvboxhost.capabilities.platform

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.example.tvboxhost.capabilities.CapabilityDescriptor
import org.json.JSONException
import org.json.JSONObject
import java.util.Locale
import java.util.UUID

class PlatformCapabilities(
    private val host: ComponentActivity,
    private val web: WebView,
    private val activeApp: () -> String?,
) {
    private class Reply(val channel: JavaScriptReplyProxy, val id: Long) {
        fun success(value: Any = JSONObject.NULL) = send("value", value)
        fun fail(message: String) = send("error", message)
        private fun send(key: String, value: Any) {
            channel.postMessage(JSONObject().put("id", id).put(key, value).toString())
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private var listening: Reply? = null
    private var recognizerOpen = false
    private val recognizer = host.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        recognizerOpen = false
        val reply = listening ?: return@registerForActivityResult
        listening = null
        val words = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            ?.firstOrNull { it.isNotBlank() }?.trim()
        when {
            result.resultCode != Activity.RESULT_OK -> reply.fail("语音识别已取消或未完成")
            words == null -> reply.fail("未识别到语音，请重试")
            else -> reply.success(words)
        }
    }

    private var engine: TextToSpeech? = null
    private var engineReady = false
    private var utterance: Utterance? = null
    private data class Utterance(val text: String, val reply: Reply, val id: String = UUID.randomUUID().toString())
    val descriptors: List<CapabilityDescriptor>

    init {
        val origins = setOf("https://${WebViewAssetLoader.DEFAULT_DOMAIN}")
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "TVBoxPlatformChannel", origins) { _, message, _, top, channel ->
                if (top && message.type == WebMessageCompat.TYPE_STRING) message.data?.let { handle(it, channel) }
            }
            val script = host.assets.open("tvbox-platform.js").bufferedReader().use { it.readText() }
            WebViewCompat.addDocumentStartJavaScript(web, script, origins)
            descriptors = listOf(
                CapabilityDescriptor("speech.recognition", 1, "TVBoxSpeech"),
                CapabilityDescriptor("speech.synthesis", 1, "TVBoxTTS"),
                CapabilityDescriptor("storage.app", 1, "TVBoxAppStorage"),
            )
        } else descriptors = emptyList()
    }

    private fun handle(data: String, channel: JavaScriptReplyProxy) {
        val request = try { JSONObject(data) } catch (_: JSONException) { return }
        val reply = Reply(channel, request.optLong("id"))
        val scope = activeApp()
        if (scope == null || !web.isShown || !host.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            reply.fail("请在当前应用的前台页面调用")
            return
        }
        when (val action = request.optString("action")) {
            "recognize" -> recognize(reply)
            "speak" -> speak(request.opt("text") as? String, reply)
            "stopSpeech" -> { stopSpeaking(); reply.success() }
            "get", "set", "remove" -> storage(scope, action, request, reply)
            else -> reply.fail("未知的能力操作")
        }
    }

    private fun recognize(reply: Reply) {
        if (recognizerOpen) {
            reply.fail("已有语音识别正在进行")
            return
        }
        stopSpeaking()
        listening = reply
        recognizerOpen = true
        try {
            recognizer.launch(speechInputIntent(host, "请说出指令"))
            return
        } catch (_: ActivityNotFoundException) {
            reply.fail("设备未安装可用的系统语音识别服务")
        } catch (_: SecurityException) {
            reply.fail("系统未允许语音识别，请检查麦克风权限")
        }
        recognizerOpen = false
        listening = null
    }

    private fun storage(scope: String, action: String, request: JSONObject, reply: Reply) {
        val key = request.opt("key") as? String
        if (key.isNullOrBlank() || key.length > 128) { reply.fail("存储键长度应为 1 至 128 个字符"); return }
        val prefs = host.getSharedPreferences("generated-app-$scope", Context.MODE_PRIVATE)
        when (action) {
            "get" -> reply.success(prefs.getString(key, null) ?: JSONObject.NULL)
            "remove" -> { prefs.edit().remove(key).apply(); reply.success() }
            "set" -> {
                val value = request.opt("value") as? String
                if (value == null || value.length > 65536) { reply.fail("请传入最多 65536 个字符的字符串"); return }
                val existing = prefs.all
                val size = existing.entries.sumOf { it.key.length + (it.value as String).length }
                val previous = existing[key] as? String
                val total = size + value.length + if (previous == null) key.length else -previous.length
                if (total > 524288) { reply.fail("应用存储已满"); return }
                prefs.edit().putString(key, value).apply()
                reply.success()
            }
        }
    }

    private fun speak(text: String?, reply: Reply) {
        if (text.isNullOrBlank() || text.length > TextToSpeech.getMaxSpeechInputLength()) {
            reply.fail("播报文字为空或过长")
            return
        }
        stopSpeaking()
        utterance = Utterance(text, reply)
        if (engineReady) { playPending(); return }
        if (engine == null) engine = TextToSpeech(host.applicationContext) { status -> main.post { initialized(status) } }
    }

    private fun initialized(status: Int) {
        val current = engine ?: return
        if (status != TextToSpeech.SUCCESS || current.setLanguage(Locale.SIMPLIFIED_CHINESE) < TextToSpeech.LANG_AVAILABLE) {
            utterance?.reply?.fail("中文语音引擎或语音包不可用")
            utterance = null
            current.shutdown()
            engine = null
            return
        }
        current.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) { main.post { finish(id, null) } }
            @Deprecated("Android TTS compatibility")
            override fun onError(id: String?) { main.post { finish(id, "系统语音播报失败") } }
            override fun onStop(id: String?, interrupted: Boolean) { main.post { finish(id, "播报已停止") } }
        })
        engineReady = true
        playPending()
    }

    private fun playPending() {
        val item = utterance ?: return
        if (engine?.speak(item.text, TextToSpeech.QUEUE_FLUSH, null, item.id) != TextToSpeech.SUCCESS)
            finish(item.id, "系统未能启动语音播报")
    }

    private fun finish(id: String?, error: String?) {
        val item = utterance ?: return
        if (item.id != id) return
        utterance = null
        if (error == null) item.reply.success() else item.reply.fail(error)
    }

    fun stopSpeaking() {
        val item = utterance ?: return
        utterance = null
        if (engineReady) engine?.stop()
        item.reply.fail("播报已停止")
    }

    fun pageChanged() {
        listening?.fail("识别页面已关闭")
        listening = null
        stopSpeaking()
    }

    fun close() {
        pageChanged()
        engine?.shutdown()
        engine = null
        engineReady = false
    }
}
