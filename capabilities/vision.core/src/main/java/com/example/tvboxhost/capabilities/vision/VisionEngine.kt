package com.example.tvboxhost.capabilities.vision

/** Requested execution plans. A driver can still partition a plan internally. */
enum class VisionBackend { HYBRID, GPU, CPU }

/** A backend owns its model state for one stream, on one inference thread. */
interface VisionModel<I, O> : AutoCloseable {
    fun infer(input: I, timestampMs: Long): O
}

/**
 * One instance per active stream. Input is borrowed for a synchronous call and
 * must remain valid if the same frame needs to be retried on a different model.
 */
class VisionEngine<I, O>(
    backends: List<VisionBackend>,
    private val create: (VisionBackend) -> VisionModel<I, O>,
    private val onFallback: (VisionBackend, Throwable) -> Unit,
) : AutoCloseable {
    private val plan = backends.distinct().also { require(it.isNotEmpty()) }
    private var index = 0
    private var model: VisionModel<I, O>? = null
    private var closed = false
    val backend: VisionBackend get() = plan[index]

    fun infer(input: I, timestampMs: Long): O {
        check(!closed) { "Vision stream has ended" }
        while (true) {
            try {
                val active = model ?: create(backend).also { model = it }
                return active.infer(input, timestampMs)
            } catch (error: Exception) {
                fallback(error)
            } catch (error: LinkageError) {
                fallback(error)
            }
        }
    }

    private fun fallback(error: Throwable) {
        release()
        if (index == plan.lastIndex) {
            closed = true
            throw error
        }
        onFallback(backend, error)
        index++
    }

    private fun release() {
        val old = model ?: return
        model = null
        try {
            old.close()
        } catch (error: Exception) {
            onFallback(backend, error)
        } catch (error: LinkageError) {
            onFallback(backend, error)
        }
    }

    override fun close() {
        closed = true
        release()
    }
}
