package com.example.tvboxhost.capabilities.hand

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View

class HandOverlay(context: Context, attrs: AttributeSet) : View(context, attrs) {
    private val density = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        strokeWidth = 2.5f * density
        strokeCap = Paint.Cap.ROUND
    }
    private var points: FloatArray? = null

    fun show(coordinates: FloatArray?) {
        points = coordinates
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val xy = points ?: return
        if (xy.size != 42) return
        paint.color = Color.CYAN
        for (chain in chains) {
            for (i in 1 until chain.size) {
                val a = chain[i - 1] * 2
                val b = chain[i] * 2
                canvas.drawLine(xy[a], xy[a + 1], xy[b], xy[b + 1], paint)
            }
        }
        paint.color = Color.WHITE
        for (i in xy.indices step 2) canvas.drawCircle(xy[i], xy[i + 1], 3f * density, paint)
    }

    // Wrist and thumb, the four fingers, and the palm.
    private val chains = arrayOf(
        intArrayOf(0, 1, 2, 3, 4), intArrayOf(5, 6, 7, 8), intArrayOf(9, 10, 11, 12),
        intArrayOf(13, 14, 15, 16), intArrayOf(17, 18, 19, 20), intArrayOf(0, 5, 9, 13, 17, 0)
    )
}
