import type { AppState, MuseApi, WebViewStatus } from "./types";

interface AndroidNativeBridge {
  call: (reqId: string, method: string, argsJson: string) => void;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidNativeBridge;
    __museAndroidResolve?: (reqId: string, payloadJson: string) => void;
    __museAndroidEmit?: (eventName: string, payloadJson: string) => void;
  }
}

/**
 * Installs window.museApi backed by Kotlin AndroidBridge when running inside the Android APK.
 * On macOS Electron, window.museApi is already provided by electron/preload.ts.
 */
export function ensureMuseApi(): void {
  if (window.museApi) return;
  if (!window.AndroidBridge) return;

  let seq = 1;
  const pending = new Map<string, (val: unknown) => void>();
  const statusListeners = new Set<(s: WebViewStatus) => void>();
  const stateSyncListeners = new Set<(s: AppState) => void>();

  window.__museAndroidResolve = (reqId: string, payloadJson: string) => {
    const fn = pending.get(reqId);
    if (!fn) return;
    pending.delete(reqId);
    try {
      fn(JSON.parse(payloadJson));
    } catch {
      fn({ ok: false, error: "Gagal membaca respons Android." });
    }
  };

  window.__museAndroidEmit = (eventName: string, payloadJson: string) => {
    try {
      const data = JSON.parse(payloadJson);
      if (eventName === "webview:status") {
        statusListeners.forEach((cb) => cb(data as WebViewStatus));
      } else if (eventName === "state:synced") {
        stateSyncListeners.forEach((cb) => cb(data as AppState));
      }
    } catch {
      // ignore malformed event
    }
  };

  function invokeAndroid<T>(method: string, args: unknown = {}): Promise<T> {
    return new Promise<T>((resolve) => {
      const reqId = `a${seq++}`;
      pending.set(reqId, (v) => resolve(v as T));
      window.AndroidBridge!.call(reqId, method, JSON.stringify(args));
    });
  }

  const androidApi: MuseApi = {
    isAndroid: true,
    getState: () => invokeAndroid("state:get"),
    saveState: (next) => invokeAndroid("state:save", { state: next }),
    showWebView: (accountId, bounds) => invokeAndroid("webview:show", { accountId, bounds }),
    setWebViewBounds: (bounds) => invokeAndroid("webview:setBounds", { bounds }),
    hideWebView: () => invokeAndroid("webview:hide"),
    navWebView: (action, value) => invokeAndroid("webview:nav", { action, value: value || "" }),
    applyAccountConfig: (accountId) => invokeAndroid("webview:applyAccountConfig", { accountId }),
    checkAccountIdentity: async () => ({ ok: false, error: "Gunakan tombol Tes IP di menu Proxy & Timezone." }),
    testProxy: (proxyUrl) => invokeAndroid("proxy:test", { proxyUrl }),
    hibernateOthers: (keepAccountId) => invokeAndroid("webview:hibernateOthers", { keepAccountId: keepAccountId || "" }),
    clearAccountData: (accountId) => invokeAndroid("webview:clearAccountData", { accountId }),
    onWebViewStatus: (cb) => {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },
    sendPromptToAccount: (accountId, promptText, referenceFilePaths) =>
      invokeAndroid("agent:sendPrompt", { accountId, promptText, referenceFilePaths }),
    captureLatestFromAccount: (accountId) => invokeAndroid("agent:captureLatest", { accountId }),
    pickFiles: (opts) => invokeAndroid("util:pickFiles", opts || {}),
    copyClipboard: (text) => invokeAndroid("util:copyClipboard", { text }),
    saveTextFile: (defaultName, content) => invokeAndroid("util:saveTextFile", { defaultName, content }),
    downloadMedia: (accountId, mediaUrl, suggestedName) =>
      invokeAndroid("util:downloadMedia", { accountId, mediaUrl, suggestedName }),
    syncGetStatus: () => invokeAndroid("sync:status"),
    syncStartServer: () => invokeAndroid("sync:startServer"),
    syncStopServer: () => invokeAndroid("sync:stopServer"),
    syncExportFile: () => invokeAndroid("sync:exportFile"),
    syncImportFile: () => invokeAndroid("sync:importFile"),
    syncPullLan: (hostPort, pin) => invokeAndroid("sync:pullLan", { hostPort, pin }),
    syncPushLan: (hostPort, pin) => invokeAndroid("sync:pushLan", { hostPort, pin }),
    onStateSynced: (cb) => {
      stateSyncListeners.add(cb);
      return () => stateSyncListeners.delete(cb);
    },
    clashImportSub: async () => ({
      ok: false,
      nodes: [],
      error: "Import Clash YAML otomatis berjalan di Muse Studio Mac (mihomo). Di Android, gunakan Clash Meta for Android lalu sinkronkan dari Mac.",
    }),
    clashGetStatus: async () => ({ running: false, binaryAvailable: false, nodeCount: 0, lastError: "" }),
    clashStop: async () => ({ ok: true }),
  };

  window.museApi = androidApi;
}
