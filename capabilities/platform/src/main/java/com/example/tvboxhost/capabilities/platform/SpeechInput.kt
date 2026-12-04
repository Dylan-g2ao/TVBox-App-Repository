package com.example.tvboxhost.capabilities.platform

import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent

fun speechInputIntent(context: Context, prompt: String): Intent =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        // Google's offline Mandarin pack uses the more specific language tag.
        val provider = resolveActivity(context.packageManager)?.packageName
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (provider == "com.google.android.tts") "cmn-Hans-CN" else "zh-CN")
        putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
    }
