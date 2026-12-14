package com.example.tvboxhost.capabilities.hand;

/**
 * One VIDEO graph per stream. When tracking fails, MediaPipe runs its palm detector
 * on the next input. Give it one nearby view of the same frame before waiting for
 * a new full frame. A missed retry never publishes the previous hand.
 */
final class HandSearch {
    private static final int MAX_AGE_MS = 120;
    private static final int ZOOM_STEPS = 4;

    interface Detect {
        /** Null selects the entire input. Results are owned by the caller. */
        float[] run(Window crop, long timestampMs);
    }

    static final class Window {
        final int x, y, width, height;

        Window(int x, int y, int width, int height) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
        }

        private void toImage(float[] points, int w, int h) {
            for (int i = 0; i < points.length; i += 2) {
                points[i] = (x + points[i] * width) / w;
                points[i + 1] = (y + points[i + 1] * height) / h;
            }
        }

        // Avoid a sudden change of coordinate system for the graph's tracking rectangle.
        private Window expand(int w, int h, int steps) {
            if (steps <= 1) return null;
            int dx = (w - width + steps - 1) / steps;
            int dy = (h - height + steps - 1) / steps;
            if (width + dx == w && height + dy == h) return null;
            return new Window(x - (x + steps - 1) / steps, y - (y + steps - 1) / steps,
                    width + dx, height + dy);
        }
    }

    private int width, height, zoomSteps;
    private Window zoom;
    private long lastFrame = Long.MIN_VALUE;
    private long graphTime = Long.MIN_VALUE;
    private boolean tracked;
    private float centerX, centerY, span;

    float[] detect(int w, int h, long stamp, Detect detector) {
        if (w != width || h != height || stamp <= lastFrame || stamp - lastFrame > MAX_AGE_MS) {
            width = w;
            height = h;
            zoom = null;
            tracked = false;
        }
        lastFrame = stamp;
        Window region = zoom;
        float[] xy = detector.run(region, nextStamp(stamp));
        if (xy.length == 0 && tracked) {
            // After a crop miss, go straight back to the full image. No alternating
            // crops or repeated retries while the room is empty.
            region = region == null ? nearby() : null;
            xy = detector.run(region, nextStamp(stamp));
            zoomSteps = ZOOM_STEPS;
        }
        tracked = xy.length != 0;
        zoom = null;
        if (tracked) {
            if (region != null) {
                region.toImage(xy, width, height);
                zoom = region.expand(width, height, zoomSteps--);
            }
            remember(xy);
        }
        return xy;
    }

    private long nextStamp(long stamp) {
        graphTime = Math.max(stamp, graphTime + 1);
        return graphTime;
    }

    private void remember(float[] xy) {
        float left = 1f, right = 0f, top = 1f, bottom = 0f;
        for (int i = 0; i < xy.length; i += 2) {
            left = Math.min(left, xy[i]);
            right = Math.max(right, xy[i]);
            top = Math.min(top, xy[i + 1]);
            bottom = Math.max(bottom, xy[i + 1]);
        }
        centerX = (left + right) * .5f;
        centerY = (top + bottom) * .5f;
        span = Math.max(right - left, bottom - top);
    }

    private Window nearby() {
        // Allow about half a hand of movement on either side. Large hands already
        // fill the view and only need a fresh full-frame detection.
        float scale = Math.max(.55f, 1.9f * span);
        if (scale >= .95f) return null;
        int w = Math.max(1, Math.round(width * scale));
        int h = Math.max(1, Math.round(height * scale));
        int x = Math.max(0, Math.min(width - w, Math.round(centerX * width - w * .5f)));
        int y = Math.max(0, Math.min(height - h, Math.round(centerY * height - h * .5f)));
        return new Window(x, y, w, h);
    }
}
