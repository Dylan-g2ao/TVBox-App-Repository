package com.example.tvboxhost.capabilities

import android.net.Uri
import androidx.webkit.WebViewAssetLoader

/** Each edited preview gets its own browser storage, while installed apps keep their existing URLs. */
object RuntimeWebOrigins {
    private const val DRAFT_DOMAIN = "tvbox-draft.invalid"
    val installedOrigin = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}"
    val bridgeOrigins = setOf(installedOrigin, "https://*.$DRAFT_DOMAIN")

    fun draftOrigin(id: String): String {
        require(id.matches(Regex("[a-z0-9][a-z0-9-]{0,62}")))
        return "https://$id.$DRAFT_DOMAIN"
    }

    fun isDraft(uri: Uri): Boolean =
        uri.scheme == "https" && uri.encodedAuthority?.endsWith(".$DRAFT_DOMAIN") == true

    fun isRuntimePage(uri: Uri): Boolean =
        (uri.scheme == "https" && uri.encodedAuthority == WebViewAssetLoader.DEFAULT_DOMAIN) || isDraft(uri)
}
