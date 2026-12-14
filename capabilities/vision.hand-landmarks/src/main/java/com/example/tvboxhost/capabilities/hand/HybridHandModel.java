package com.example.tvboxhost.capabilities.hand;

import android.content.res.AssetManager;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.GZIPInputStream;

/** Rebuilds the hybrid task in memory from the pinned MediaPipe v1 asset and a small template. */
public final class HybridHandModel {
    // The aligned ZIP has two bytes of padding before each local header. These ranges are
    // valid only for the exact uncompressed source task checked below.
    private static final String SOURCE_SHA256 =
            "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1";
    private static final int TASK_SIZE = 7_819_105;
    private static final int PALM_START = 52, PALM_LENGTH = 2_339_878;
    private static final int LANDMARK_START = 2_339_992, LANDMARK_LENGTH = 5_478_949;

    private HybridHandModel() {}

    public static ByteBuffer load(AssetManager original, AssetManager hybrid) throws IOException {
        byte[] source = new byte[TASK_SIZE];
        try (InputStream input = original.open("hand_landmarker.task")) {
            if (read(input, source) != TASK_SIZE) throw new IOException("Truncated hand model");
        }
        verify(source, source.length, SOURCE_SHA256);
        // The quantized task must be smaller than its floating-point source.
        byte[] model = new byte[TASK_SIZE];
        int length;
        try (InputStream compressed = hybrid.open("hand-hybrid.task.zero.gz");
             GZIPInputStream input = new GZIPInputStream(compressed)) {
            length = read(input, model);
        }
        apply(source, model, length, text(hybrid, "hand-hybrid.task.map", 64 * 1024));
        verify(model, length, text(hybrid, "hand-hybrid.task.sha256", 128));
        ByteBuffer result = ByteBuffer.allocateDirect(length).order(ByteOrder.nativeOrder());
        // Leave the caller's buffer at position zero without covariant Buffer APIs on API 24.
        result.duplicate().put(model, 0, length);
        return result;
    }

    static int read(InputStream input, byte[] bytes) throws IOException {
        int size = 0;
        while (size < bytes.length) {
            int n = input.read(bytes, size, bytes.length - size);
            if (n == -1) return size;
            size += n;
        }
        if (input.read() != -1) throw new IOException("Hand model asset exceeds size limit");
        return size;
    }

    private static String text(AssetManager assets, String name, int limit) throws IOException {
        try (InputStream input = assets.open(name)) {
            byte[] bytes = new byte[limit];
            return new String(bytes, 0, read(input, bytes), StandardCharsets.US_ASCII).trim();
        }
    }

    static void apply(byte[] source, byte[] model, int length, String map) throws IOException {
        if (source.length != TASK_SIZE || length <= 0 || length > model.length || map.isEmpty()) {
            throw new IOException("Invalid hand model size or empty weight map");
        }
        int end = 0;
        for (String line : map.split("\\n")) {
            String[] fields = line.trim().split("\\s+");
            if (fields.length != 4) throw new IOException("Invalid hand model weight map");
            int dest, offset, count, bits;
            try {
                dest = Integer.parseInt(fields[0]);
                offset = Integer.parseInt(fields[1]);
                count = Integer.parseInt(fields[2]);
                bits = Integer.parseInt(fields[3]);
            } catch (NumberFormatException e) {
                throw new IOException("Invalid hand model weight field", e);
            }
            if (count <= 0 || dest < end || dest > length - count || offset < 0) {
                throw new IOException("Invalid hand model weight range");
            }
            end = dest + count;
            // A zero scale encodes an unmodified byte range of the palm detector.
            if (bits == 0) {
                if (offset > PALM_LENGTH - count) throw new IOException("Invalid palm model range");
                System.arraycopy(source, PALM_START + offset, model, dest, count);
                continue;
            }
            float scale = Float.intBitsToFloat(bits);
            if (!Float.isFinite(scale) || scale <= 0 || count > (LANDMARK_LENGTH - offset) / 2) {
                throw new IOException("Invalid landmark scale or weight range");
            }
            int pos = LANDMARK_START + offset;
            for (int i = 0; i < count; i++, pos += 2) {
                int half = (source[pos] & 255) | ((source[pos + 1] & 255) << 8);
                double value = float16(half) / (double) scale;
                long quantized = Math.round(value);
                model[dest + i] = (byte) (Math.max(-128, Math.min(127, quantized)) + 128);
            }
        }
    }

    // android.util.Half requires API 26. Expand little-endian finite binary16 on API 24 too.
    private static float float16(int half) throws IOException {
        int magnitude = half & 0x7fff;
        if (magnitude >= 0x7c00) throw new IOException("Non-finite hand model weight");
        float value = magnitude < 1024 ? magnitude * 0x1.0p-24f
                : Float.intBitsToFloat((magnitude << 13) + ((127 - 15) << 23));
        return (half & 0x8000) == 0 ? value : -value;
    }

    static void verify(byte[] bytes, int length, String expected) throws IOException {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IOException("SHA-256 unavailable", e);
        }
        digest.update(bytes, 0, length);
        StringBuilder actual = new StringBuilder(64);
        for (byte b : digest.digest()) {
            actual.append(Character.forDigit((b & 255) >>> 4, 16));
            actual.append(Character.forDigit(b & 15, 16));
        }
        if (!actual.toString().equalsIgnoreCase(expected)) throw new IOException("Hand model hash mismatch");
    }
}
