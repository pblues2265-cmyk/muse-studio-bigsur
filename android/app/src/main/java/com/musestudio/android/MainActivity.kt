package com.musestudio.android

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URL
import java.util.TimeZone
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var rootLayout: FrameLayout
    private lateinit var uiWebView: WebView
    private var accountWebView: WebView? = null
    private var activeAccountId: String? = null
    private var activeAccountUrl: String = ""
    private var activeAccountTimezone: String = "Asia/Jakarta"

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newCachedThreadPool()

    private lateinit var stateFile: File
    private lateinit var cookiesDir: File

    private var pendingImportReqId: String? = null
    private var pendingExportReqId: String? = null
    private var pendingSaveTextReqId: String? = null
    private var pendingSaveTextContent: String = ""
    private var pendingPickFilesReqId: String? = null

    private lateinit var importSyncLauncher: ActivityResultLauncher<Array<String>>
    private lateinit var exportSyncLauncher: ActivityResultLauncher<String>
    private lateinit var saveTextLauncher: ActivityResultLauncher<String>
    private lateinit var pickFilesLauncher: ActivityResultLauncher<Array<String>>

    private val cleanChromeUa =
        "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        stateFile = File(filesDir, "muse-studio-state.json")
        cookiesDir = File(filesDir, "cookies").apply { mkdirs() }

        registerActivityLaunchers()

        rootLayout = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0c0f15"))
        }
        setContentView(rootLayout)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        uiWebView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0c0f15"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }
            addJavascriptInterface(NativeBridge(), "AndroidBridge")
        }

        rootLayout.addView(
            uiWebView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        uiWebView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    private fun registerActivityLaunchers() {
        importSyncLauncher =
            registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
                val reqId = pendingImportReqId ?: return@registerForActivityResult
                pendingImportReqId = null
                if (uri == null) {
                    resolveJs(reqId, JSONObject().put("ok", false))
                    return@registerForActivityResult
                }
                ioExecutor.execute {
                    try {
                        val raw = contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                            ?: throw IllegalStateException("Tidak bisa membaca file")
                        val bundle = JSONObject(raw)
                        val result = applySyncBundle(bundle)
                        resolveJs(reqId, result)
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal import"))
                    }
                }
            }

        exportSyncLauncher =
            registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? ->
                val reqId = pendingExportReqId ?: return@registerForActivityResult
                pendingExportReqId = null
                if (uri == null) {
                    resolveJs(reqId, JSONObject().put("ok", false))
                    return@registerForActivityResult
                }
                ioExecutor.execute {
                    try {
                        val bundle = buildSyncBundle()
                        contentResolver.openOutputStream(uri)?.use { out ->
                            out.write(bundle.toString().toByteArray(Charsets.UTF_8))
                        }
                        val accCount = bundle.optJSONObject("state")?.optJSONArray("accounts")?.length() ?: 0
                        resolveJs(
                            reqId,
                            JSONObject()
                                .put("ok", true)
                                .put("accounts", accCount)
                                .put("filePath", uri.lastPathSegment ?: "MuseStudio-FullSync.msync.json")
                        )
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal export"))
                    }
                }
            }

        saveTextLauncher =
            registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri: Uri? ->
                val reqId = pendingSaveTextReqId ?: return@registerForActivityResult
                val content = pendingSaveTextContent
                pendingSaveTextReqId = null
                pendingSaveTextContent = ""
                if (uri == null) {
                    resolveJs(reqId, JSONObject().put("ok", false))
                    return@registerForActivityResult
                }
                ioExecutor.execute {
                    try {
                        contentResolver.openOutputStream(uri)?.use { out ->
                            out.write(content.toByteArray(Charsets.UTF_8))
                        }
                        resolveJs(reqId, JSONObject().put("ok", true).put("filePath", uri.lastPathSegment ?: "file"))
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal simpan"))
                    }
                }
            }

        pickFilesLauncher =
            registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
                val reqId = pendingPickFilesReqId ?: return@registerForActivityResult
                pendingPickFilesReqId = null
                ioExecutor.execute {
                    val arr = JSONArray()
                    for (uri in uris) {
                        try {
                            val name = queryFileName(uri) ?: "file_${System.currentTimeMillis()}"
                            val localFile = File(cacheDir, "pick_${System.currentTimeMillis()}_$name")
                            contentResolver.openInputStream(uri)?.use { inp ->
                                localFile.outputStream().use { out -> inp.copyTo(out) }
                            }
                            val lower = name.lowercase()
                            val kind = when {
                                lower.endsWith(".mp4") || lower.endsWith(".mov") || lower.endsWith(".webm") -> "video"
                                lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") -> "image"
                                else -> "file"
                            }
                            arr.put(
                                JSONObject()
                                    .put("kind", kind)
                                    .put("name", name)
                                    .put("localPath", localFile.absolutePath)
                                    .put("url", "file://${localFile.absolutePath}")
                            )
                        } catch (_: Exception) {
                        }
                    }
                    resolveJs(reqId, arr)
                }
            }
    }

    private fun queryFileName(uri: Uri): String? {
        contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) return cursor.getString(idx)
        }
        return uri.lastPathSegment
    }

    private fun resolveJs(reqId: String, payload: Any) {
        val jsonStr = payload.toString()
        val js = "window.__museAndroidResolve && window.__museAndroidResolve(${JSONObject.quote(reqId)}, ${JSONObject.quote(jsonStr)});"
        mainHandler.post { uiWebView.evaluateJavascript(js, null) }
    }

    private fun emitJs(eventName: String, payload: JSONObject) {
        val js = "window.__museAndroidEmit && window.__museAndroidEmit(${JSONObject.quote(eventName)}, ${JSONObject.quote(payload.toString())});"
        mainHandler.post { uiWebView.evaluateJavascript(js, null) }
    }

    private fun loadState(): JSONObject {
        if (stateFile.exists()) {
            try {
                return JSONObject(stateFile.readText(Charsets.UTF_8))
            } catch (_: Exception) {
            }
        }
        return JSONObject()
            .put("version", 1)
            .put("accounts", JSONArray())
            .put("proxies", JSONArray())
            .put("groups", JSONArray())
            .put("studioJobs", JSONArray())
            .put("flows", JSONArray())
            .put("affiliates", JSONArray())
            .put("listings", JSONArray())
            .put("autoPosts", JSONArray())
            .put(
                "settings",
                JSONObject()
                    .put("maxActiveWebViews", 1)
                    .put("autoScrollOutput", true)
                    .put("defaultTimezone", "Asia/Jakarta")
                    .put("responseTimeoutSec", 90)
                    .put("soundEnabled", true)
                    .put("soundPreset", "glass")
                    .put("soundVolume", 85)
                    .put("desktopNotifyEnabled", true)
            )
    }

    private fun saveState(state: JSONObject) {
        val tmp = File(filesDir, "muse-studio-state.json.tmp")
        tmp.writeText(state.toString(2), Charsets.UTF_8)
        tmp.renameTo(stateFile)
    }

    private fun findAccount(accountId: String): JSONObject? {
        val arr = loadState().optJSONArray("accounts") ?: return null
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") == accountId) return obj
        }
        return null
    }

    private fun saveActiveAccountCookies() {
        val id = activeAccountId ?: return
        val url = activeAccountUrl
        if (url.isBlank()) return
        try {
            val cm = CookieManager.getInstance()
            val rawCookieHeader = cm.getCookie(url) ?: return
            val existingFile = File(cookiesDir, "$id.json")
            val list = if (existingFile.exists()) {
                try {
                    JSONArray(existingFile.readText(Charsets.UTF_8))
                } catch (_: Exception) {
                    JSONArray()
                }
            } else {
                JSONArray()
            }

            val host = try {
                URL(url).host
            } catch (_: Exception) {
                ""
            }
            val map = LinkedHashMap<String, JSONObject>()
            for (i in 0 until list.length()) {
                val c = list.optJSONObject(i) ?: continue
                map["${c.optString("domain")}|${c.optString("name")}"] = c
            }
            for (pair in rawCookieHeader.split(";")) {
                val idx = pair.indexOf('=')
                if (idx <= 0) continue
                val name = pair.substring(0, idx).trim()
                val value = pair.substring(idx + 1).trim()
                if (name.isEmpty()) continue
                val rec = JSONObject()
                    .put("name", name)
                    .put("value", value)
                    .put("domain", host)
                    .put("path", "/")
                    .put("secure", url.startsWith("https"))
                    .put("url", url)
                map["$host|$name"] = rec
            }
            val out = JSONArray()
            for (v in map.values) out.put(v)
            existingFile.writeText(out.toString(), Charsets.UTF_8)
        } catch (_: Exception) {
        }
    }

    private fun restoreCookiesForAccount(accountId: String, onDone: () -> Unit) {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.removeAllCookies {
            val file = File(cookiesDir, "$accountId.json")
            if (file.exists()) {
                try {
                    val arr = JSONArray(file.readText(Charsets.UTF_8))
                    for (i in 0 until arr.length()) {
                        val c = arr.optJSONObject(i) ?: continue
                        val url = c.optString("url")
                        val name = c.optString("name")
                        val value = c.optString("value")
                        if (url.isBlank() || name.isBlank()) continue
                        val sb = StringBuilder("$name=$value")
                        val domain = c.optString("domain")
                        if (domain.isNotBlank()) sb.append("; Domain=$domain")
                        val path = c.optString("path", "/")
                        if (path.isNotBlank()) sb.append("; Path=$path")
                        if (c.optBoolean("secure", false)) sb.append("; Secure")
                        cm.setCookie(url, sb.toString())
                    }
                } catch (_: Exception) {
                }
            }
            cm.flush()
            onDone()
        }
    }

    private fun applyProxyForAccount(proxyRaw: String, onDone: () -> Unit) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            onDone()
            return
        }
        val trimmed = proxyRaw.trim()
        try {
            val ctrl = ProxyController.getInstance()
            if (trimmed.isEmpty()) {
                ctrl.clearProxyOverride({ it.run() }, { onDone() })
            } else {
                val withScheme = if (trimmed.contains("://")) trimmed else "http://$trimmed"
                val u = URL(withScheme)
                val cleanRule = "${u.protocol}://${u.host}${if (u.port > 0) ":${u.port}" else ""}"
                val cfg = ProxyConfig.Builder()
                    .addProxyRule(cleanRule)
                    .addBypassRule("localhost")
                    .addBypassRule("127.0.0.1")
                    .addBypassRule("appassets.androidplatform.net")
                    .build()
                ctrl.setProxyOverride(cfg, { it.run() }, { onDone() })
            }
        } catch (_: Exception) {
            onDone()
        }
    }

    private fun buildTimezoneShimJs(tzId: String): String {
        val tz = TimeZone.getTimeZone(tzId.ifBlank { "Asia/Jakarta" })
        val offsetMins = -(tz.rawOffset / 60000)
        return """
            (function(){
              try {
                const targetTz = ${JSONObject.quote(tz.id)};
                const targetOffset = $offsetMins;
                Date.prototype.getTimezoneOffset = function(){ return targetOffset; };
                const OrigDTF = Intl.DateTimeFormat;
                Intl.DateTimeFormat = function(locales, options) {
                  const opt = Object.assign({}, options || {});
                  if (!opt.timeZone) opt.timeZone = targetTz;
                  return new OrigDTF(locales, opt);
                };
                Intl.DateTimeFormat.prototype = OrigDTF.prototype;
                Intl.DateTimeFormat.supportedLocalesOf = OrigDTF.supportedLocalesOf;
              } catch(e) {}
            })();
        """.trimIndent()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureAccountWebView(): WebView {
        accountWebView?.let { return it }
        val wv = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0a0d14"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.userAgentString = cleanChromeUa
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.mediaPlaybackRequiresUserGesture = false
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    if (!url.isNullOrBlank()) activeAccountUrl = url
                    view?.evaluateJavascript(buildTimezoneShimJs(activeAccountTimezone), null)
                    emitAccountStatus(true)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (!url.isNullOrBlank()) activeAccountUrl = url
                    view?.evaluateJavascript(buildTimezoneShimJs(activeAccountTimezone), null)
                    saveActiveAccountCookies()
                    emitAccountStatus(false)
                }
            }
        }
        accountWebView = wv
        rootLayout.addView(wv, FrameLayout.LayoutParams(1, 1))
        wv.visibility = View.GONE
        return wv
    }

    private fun emitAccountStatus(loading: Boolean) {
        val wv = accountWebView
        val ids = JSONArray()
        activeAccountId?.let { ids.put(it) }
        val payload = JSONObject()
            .put("accountId", activeAccountId ?: JSONObject.NULL)
            .put("url", wv?.url ?: activeAccountUrl)
            .put("title", wv?.title ?: "")
            .put("isLoading", loading)
            .put("canGoBack", wv?.canGoBack() ?: false)
            .put("canGoForward", wv?.canGoForward() ?: false)
            .put("activeViewIds", ids)
        emitJs("webview:status", payload)
    }

    private fun positionAccountWebView(bounds: JSONObject) {
        val wv = accountWebView ?: return
        val density = resources.displayMetrics.density
        val x = (bounds.optDouble("x", 0.0) * density).toInt()
        val y = (bounds.optDouble("y", 0.0) * density).toInt()
        val w = (bounds.optDouble("width", 0.0) * density).toInt().coerceAtLeast(1)
        val h = (bounds.optDouble("height", 0.0) * density).toInt().coerceAtLeast(1)
        val lp = FrameLayout.LayoutParams(w, h).apply {
            leftMargin = x
            topMargin = y
        }
        wv.layoutParams = lp
        wv.visibility = View.VISIBLE
    }

    private fun buildSyncBundle(): JSONObject {
        saveActiveAccountCookies()
        val state = loadState()
        val cookiesObj = JSONObject()
        val accounts = state.optJSONArray("accounts") ?: JSONArray()
        for (i in 0 until accounts.length()) {
            val acc = accounts.optJSONObject(i) ?: continue
            val id = acc.optString("id")
            val f = File(cookiesDir, "$id.json")
            if (f.exists()) {
                try {
                    cookiesObj.put(id, JSONArray(f.readText(Charsets.UTF_8)))
                } catch (_: Exception) {
                    cookiesObj.put(id, JSONArray())
                }
            } else {
                cookiesObj.put(id, JSONArray())
            }
        }
        return JSONObject()
            .put("bundleVersion", 1)
            .put("exportedAt", System.currentTimeMillis())
            .put("sourceDevice", "android")
            .put("state", state)
            .put("accountCookies", cookiesObj)
    }

    private fun applySyncBundle(bundle: JSONObject): JSONObject {
        val state = bundle.optJSONObject("state")
            ?: return JSONObject().put("ok", false).put("error", "Bundle sync tidak valid.")
        saveState(state)
        var cookieCount = 0
        val cookiesMap = bundle.optJSONObject("accountCookies")
        if (cookiesMap != null) {
            val keys = cookiesMap.keys()
            while (keys.hasNext()) {
                val id = keys.next()
                val arr = cookiesMap.optJSONArray(id) ?: continue
                File(cookiesDir, "$id.json").writeText(arr.toString(), Charsets.UTF_8)
                cookieCount += arr.length()
            }
        }
        val accCount = state.optJSONArray("accounts")?.length() ?: 0
        return JSONObject()
            .put("ok", true)
            .put("state", state)
            .put("accounts", accCount)
            .put("cookies", cookieCount)
    }

    private inner class NativeBridge {
        @JavascriptInterface
        fun call(reqId: String, method: String, argsJson: String) {
            val args = try {
                JSONObject(argsJson)
            } catch (_: Exception) {
                JSONObject()
            }

            when (method) {
                "state:get" -> ioExecutor.execute { resolveJs(reqId, loadState()) }

                "state:save" -> ioExecutor.execute {
                    val st = args.optJSONObject("state") ?: loadState()
                    saveState(st)
                    resolveJs(reqId, st)
                }

                "webview:show" -> mainHandler.post {
                    val accountId = args.optString("accountId")
                    val bounds = args.optJSONObject("bounds") ?: JSONObject()
                    val acc = findAccount(accountId)
                    if (acc == null) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", "Akun tidak ditemukan"))
                        return@post
                    }
                    val wv = ensureAccountWebView()
                    if (activeAccountId != accountId) {
                        saveActiveAccountCookies()
                        activeAccountId = accountId
                        activeAccountUrl = acc.optString("url", "https://www.meta.ai/")
                        activeAccountTimezone = acc.optString("timezone", "Asia/Jakarta")
                        applyProxyForAccount(acc.optString("proxy", "")) {
                            restoreCookiesForAccount(accountId) {
                                mainHandler.post {
                                    positionAccountWebView(bounds)
                                    wv.loadUrl(activeAccountUrl)
                                    emitAccountStatus(true)
                                    resolveJs(reqId, JSONObject().put("ok", true))
                                }
                            }
                        }
                    } else {
                        positionAccountWebView(bounds)
                        emitAccountStatus(false)
                        resolveJs(reqId, JSONObject().put("ok", true))
                    }
                }

                "webview:setBounds" -> mainHandler.post {
                    val bounds = args.optJSONObject("bounds") ?: JSONObject()
                    positionAccountWebView(bounds)
                    resolveJs(reqId, JSONObject().put("ok", true))
                }

                "webview:hide" -> mainHandler.post {
                    saveActiveAccountCookies()
                    accountWebView?.visibility = View.GONE
                    resolveJs(reqId, JSONObject().put("ok", true))
                }

                "webview:nav" -> mainHandler.post {
                    val action = args.optString("action")
                    val value = args.optString("value")
                    val wv = accountWebView
                    if (wv != null) {
                        when (action) {
                            "back" -> if (wv.canGoBack()) wv.goBack()
                            "forward" -> if (wv.canGoForward()) wv.goForward()
                            "reload" -> wv.reload()
                            "home" -> if (activeAccountUrl.isNotBlank()) wv.loadUrl(activeAccountUrl)
                            "goto" -> if (value.isNotBlank()) {
                                val next = if (value.startsWith("http")) value else "https://$value"
                                wv.loadUrl(next)
                            }
                        }
                    }
                    resolveJs(reqId, JSONObject().put("ok", true))
                }

                "webview:applyAccountConfig" -> mainHandler.post {
                    val accountId = args.optString("accountId")
                    val acc = findAccount(accountId)
                    if (acc != null && activeAccountId == accountId) {
                        activeAccountTimezone = acc.optString("timezone", "Asia/Jakarta")
                        applyProxyForAccount(acc.optString("proxy", "")) {
                            resolveJs(reqId, JSONObject().put("ok", true))
                        }
                    } else {
                        resolveJs(reqId, JSONObject().put("ok", true))
                    }
                }

                "webview:hibernateOthers" -> mainHandler.post {
                    val keep = args.optString("keepAccountId")
                    var closed = 0
                    if (activeAccountId != null && activeAccountId != keep) {
                        saveActiveAccountCookies()
                        accountWebView?.let {
                            rootLayout.removeView(it)
                            it.destroy()
                        }
                        accountWebView = null
                        activeAccountId = null
                        closed = 1
                    }
                    emitAccountStatus(false)
                    resolveJs(reqId, JSONObject().put("ok", true).put("closed", closed))
                }

                "webview:clearAccountData" -> mainHandler.post {
                    val accountId = args.optString("accountId")
                    File(cookiesDir, "$accountId.json").delete()
                    if (activeAccountId == accountId) {
                        CookieManager.getInstance().removeAllCookies(null)
                        CookieManager.getInstance().flush()
                    }
                    resolveJs(reqId, JSONObject().put("ok", true))
                }

                "proxy:test" -> ioExecutor.execute {
                    val raw = args.optString("proxyUrl").trim()
                    val started = System.currentTimeMillis()
                    try {
                        val conn = if (raw.isEmpty()) {
                            URL("https://api.ipify.org?format=json").openConnection() as HttpURLConnection
                        } else {
                            val withScheme = if (raw.contains("://")) raw else "http://$raw"
                            val u = URL(withScheme)
                            val type = if (u.protocol.startsWith("socks")) Proxy.Type.SOCKS else Proxy.Type.HTTP
                            val port = if (u.port > 0) u.port else if (type == Proxy.Type.SOCKS) 1080 else 8080
                            val proxy = Proxy(type, InetSocketAddress(u.host, port))
                            URL("https://api.ipify.org?format=json").openConnection(proxy) as HttpURLConnection
                        }
                        conn.connectTimeout = 8000
                        conn.readTimeout = 8000
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val ip = JSONObject(body).optString("ip", "Terhubung")
                        resolveJs(
                            reqId,
                            JSONObject()
                                .put("ok", true)
                                .put("ip", ip)
                                .put("latencyMs", System.currentTimeMillis() - started)
                        )
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal konek proxy"))
                    }
                }

                "agent:sendPrompt" -> mainHandler.post {
                    val accountId = args.optString("accountId")
                    val promptText = args.optString("promptText")
                    runAndroidPrompt(reqId, accountId, promptText)
                }

                "agent:captureLatest" -> mainHandler.post {
                    captureAndroidLatest(reqId)
                }

                "util:copyClipboard" -> mainHandler.post {
                    val text = args.optString("text")
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("MuseStudio", text))
                    resolveJs(reqId, JSONObject().put("ok", true))
                }

                "util:pickFiles" -> mainHandler.post {
                    pendingPickFilesReqId = reqId
                    pickFilesLauncher.launch(arrayOf("*/*"))
                }

                "util:saveTextFile" -> mainHandler.post {
                    val defaultName = args.optString("defaultName", "export.txt")
                    pendingSaveTextReqId = reqId
                    pendingSaveTextContent = args.optString("content", "")
                    saveTextLauncher.launch(defaultName)
                }

                "util:downloadMedia" -> ioExecutor.execute {
                    val urlStr = args.optString("mediaUrl")
                    val name = args.optString("suggestedName", "media.bin").replace(Regex("[^a-zA-Z0-9._-]"), "_")
                    try {
                        val dir = File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "MuseStudio"
                        ).apply { mkdirs() }
                        val outFile = File(dir, "${System.currentTimeMillis()}_$name")
                        val conn = URL(urlStr).openConnection() as HttpURLConnection
                        val cookie = CookieManager.getInstance().getCookie(urlStr)
                        if (!cookie.isNullOrBlank()) conn.setRequestProperty("Cookie", cookie)
                        conn.inputStream.use { inp -> outFile.outputStream().use { out -> inp.copyTo(out) } }
                        resolveJs(reqId, JSONObject().put("ok", true).put("filePath", outFile.absolutePath))
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal download"))
                    }
                }

                "sync:status" -> resolveJs(
                    reqId,
                    JSONObject().put("running", false).put("port", 48912).put("pin", "").put("addresses", JSONArray())
                )

                "sync:startServer", "sync:stopServer" -> resolveJs(
                    reqId,
                    JSONObject().put("ok", false).put("error", "Server WiFi dijalankan dari Muse Studio Mac.")
                )

                "sync:exportFile" -> mainHandler.post {
                    pendingExportReqId = reqId
                    exportSyncLauncher.launch("MuseStudio-FullSync.msync.json")
                }

                "sync:importFile" -> mainHandler.post {
                    pendingImportReqId = reqId
                    importSyncLauncher.launch(arrayOf("application/json", "*/*"))
                }

                "sync:pullLan" -> ioExecutor.execute {
                    val hostPort = args.optString("hostPort").trim()
                    val pin = args.optString("pin").trim()
                    try {
                        val base = if (hostPort.startsWith("http")) hostPort else "http://$hostPort"
                        val url = URL("${base.trimEnd('/')}/api/sync?pin=${Uri.encode(pin)}")
                        val conn = (url.openConnection() as HttpURLConnection).apply {
                            connectTimeout = 10000
                            readTimeout = 20000
                            setRequestProperty("X-Sync-Pin", pin)
                        }
                        val code = conn.responseCode
                        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                            ?.bufferedReader()?.use { it.readText() } ?: ""
                        if (code !in 200..299) {
                            resolveJs(reqId, JSONObject().put("ok", false).put("error", body.ifBlank { "HTTP $code" }))
                            return@execute
                        }
                        val bundle = JSONObject(body)
                        val result = applySyncBundle(bundle)
                        resolveJs(reqId, result)
                    } catch (e: Exception) {
                        resolveJs(
                            reqId,
                            JSONObject().put("ok", false).put("error", e.message ?: "Gagal terhubung ke Mac")
                        )
                    }
                }

                "sync:pushLan" -> ioExecutor.execute {
                    val hostPort = args.optString("hostPort").trim()
                    val pin = args.optString("pin").trim()
                    try {
                        val base = if (hostPort.startsWith("http")) hostPort else "http://$hostPort"
                        val url = URL("${base.trimEnd('/')}/api/sync?pin=${Uri.encode(pin)}")
                        val bundle = buildSyncBundle()
                        val conn = (url.openConnection() as HttpURLConnection).apply {
                            requestMethod = "POST"
                            doOutput = true
                            connectTimeout = 10000
                            readTimeout = 20000
                            setRequestProperty("Content-Type", "application/json")
                            setRequestProperty("X-Sync-Pin", pin)
                        }
                        conn.outputStream.use { it.write(bundle.toString().toByteArray(Charsets.UTF_8)) }
                        val code = conn.responseCode
                        if (code in 200..299) {
                            val accCount = bundle.optJSONObject("state")?.optJSONArray("accounts")?.length() ?: 0
                            resolveJs(reqId, JSONObject().put("ok", true).put("accounts", accCount))
                        } else {
                            resolveJs(reqId, JSONObject().put("ok", false).put("error", "HTTP $code"))
                        }
                    } catch (e: Exception) {
                        resolveJs(reqId, JSONObject().put("ok", false).put("error", e.message ?: "Gagal kirim ke Mac"))
                    }
                }

                else -> resolveJs(reqId, JSONObject().put("ok", false).put("error", "Unknown method: $method"))
            }
        }
    }

    private fun runAndroidPrompt(reqId: String, accountId: String, promptText: String) {
        val acc = findAccount(accountId)
        if (acc == null) {
            resolveJs(reqId, JSONObject().put("ok", false).put("text", "").put("media", JSONArray()).put("error", "Akun tidak ditemukan"))
            return
        }
        val wv = ensureAccountWebView()
        val doInject = {
            val injectJs = """
                (function(){
                  const text = ${JSONObject.quote(promptText)};
                  const list = [
                    ...Array.from(document.querySelectorAll('rich-textarea [contenteditable="true"]')),
                    ...Array.from(document.querySelectorAll('[contenteditable="true"]')),
                    ...Array.from(document.querySelectorAll('textarea'))
                  ].filter(el => el.getBoundingClientRect().width > 30);
                  if (!list.length) return JSON.stringify({ok:false, error:'Kolom chat tidak ditemukan. Buka tab Akun & Web untuk memastikan sudah login.'});
                  list.sort((a,b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
                  const input = list[0];
                  input.focus();
                  if (input.tagName === 'TEXTAREA') {
                    input.value = text;
                    input.dispatchEvent(new Event('input', {bubbles:true}));
                  } else {
                    document.execCommand('selectAll', false);
                    document.execCommand('insertText', false, text);
                  }
                  const btns = Array.from(document.querySelectorAll('button, [role="button"]')).filter(b => {
                    const l = ((b.getAttribute('aria-label')||'')+' '+(b.textContent||'')).toLowerCase();
                    return /send|kirim|submit|generate|buat/.test(l) && !b.disabled;
                  });
                  if (btns.length) btns[btns.length-1].click();
                  else input.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', keyCode:13, bubbles:true}));
                  return JSON.stringify({ok:true});
                })();
            """.trimIndent()

            wv.evaluateJavascript(injectJs) { raw ->
                val clean = parseEvalJsonString(raw)
                val obj = try { JSONObject(clean) } catch (_: Exception) { JSONObject().put("ok", false) }
                if (!obj.optBoolean("ok", false)) {
                    resolveJs(
                        reqId,
                        JSONObject().put("ok", false).put("text", "").put("media", JSONArray())
                            .put("error", obj.optString("error", "Gagal mengirim prompt."))
                    )
                } else {
                    mainHandler.postDelayed({ captureAndroidLatest(reqId) }, 12000)
                }
            }
        }

        if (activeAccountId != accountId) {
            saveActiveAccountCookies()
            activeAccountId = accountId
            activeAccountUrl = acc.optString("url", "https://www.meta.ai/")
            activeAccountTimezone = acc.optString("timezone", "Asia/Jakarta")
            applyProxyForAccount(acc.optString("proxy", "")) {
                restoreCookiesForAccount(accountId) {
                    mainHandler.post {
                        wv.loadUrl(activeAccountUrl)
                        mainHandler.postDelayed({ doInject() }, 4500)
                    }
                }
            }
        } else {
            doInject()
        }
    }

    private fun captureAndroidLatest(reqId: String) {
        val wv = accountWebView
        if (wv == null) {
            resolveJs(reqId, JSONObject().put("ok", false).put("text", "").put("media", JSONArray()).put("error", "Belum ada tab web aktif."))
            return
        }
        val extractJs = """
            (function(){
              const sels = ['model-response .markdown','model-response','[data-message-author-role="assistant"]','article','.prose'];
              let blocks = [];
              for (const s of sels) {
                const f = Array.from(document.querySelectorAll(s)).map(e => (e.innerText||'').trim()).filter(t => t.length > 8);
                if (f.length) { blocks = f; break; }
              }
              const media = [];
              for (const v of Array.from(document.querySelectorAll('video'))) {
                const src = v.currentSrc || v.src || '';
                if (src) media.push({kind:'video', url:src, name:'video-hasil.mp4'});
              }
              for (const i of Array.from(document.querySelectorAll('img'))) {
                if ((i.naturalWidth||0) >= 180 && i.src) media.push({kind:'image', url:i.src, name:'gambar-hasil.png'});
              }
              return JSON.stringify({ok:true, text: blocks.length ? blocks[blocks.length-1] : '', media: media.slice(-4)});
            })();
        """.trimIndent()
        wv.evaluateJavascript(extractJs) { raw ->
            val clean = parseEvalJsonString(raw)
            try {
                resolveJs(reqId, JSONObject(clean))
            } catch (_: Exception) {
                resolveJs(reqId, JSONObject().put("ok", true).put("text", "").put("media", JSONArray()))
            }
        }
    }

    private fun parseEvalJsonString(raw: String?): String {
        if (raw.isNullOrBlank() || raw == "null") return "{}"
        return try {
            JSONArray("[$raw]").getString(0)
        } catch (_: Exception) {
            raw
        }
    }

    override fun onPause() {
        super.onPause()
        saveActiveAccountCookies()
    }
}
