package com.example.tvboxhost.capabilities

import android.app.Dialog
import android.view.ViewGroup
import kotlin.math.roundToInt

/** Size Runtime dialogs to the current app window, including in split-screen. */
fun <T : Dialog> T.fitRuntimeWindow(): T {
    val resources = context.resources
    val widthDp = resources.configuration.screenWidthDp
    if (widthDp > 32) {
        val width = (minOf(640, widthDp - 32) * resources.displayMetrics.density).roundToInt()
        window?.setLayout(width, ViewGroup.LayoutParams.WRAP_CONTENT)
    }
    return this
}
