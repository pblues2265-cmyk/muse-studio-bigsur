import { contextBridge, ipcRenderer } from "electron";
import type { AppState, MediaAttachment, PromptRunResult, WebViewStatus } from "./types";

const api = {
  getState: (): Promise<AppState> => ipcRenderer.invoke("state:get"),
  saveState: (next: AppState): Promise<AppState> => ipcRenderer.invoke("state:save", next),

  showWebView: (
    accountId: string,
    bounds: { x: number; y: number; width: number; height: number }
  ): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke("webview:show", accountId, bounds),

  setWebViewBounds: (bounds: { x: number; y: number; width: number; height: number }): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("webview:setBounds", bounds),

  hideWebView: (): Promise<{ ok: boolean }> => ipcRenderer.invoke("webview:hide"),

  navWebView: (
    action: "back" | "forward" | "reload" | "home" | "goto" | "devtools",
    value?: string
  ): Promise<{ ok: boolean }> => ipcRenderer.invoke("webview:nav", action, value),

  applyAccountConfig: (accountId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("webview:applyAccountConfig", accountId),

  checkAccountIdentity: (
    accountId: string
  ): Promise<{ ok: boolean; ip?: string; country?: string; browserTz?: string; proxy?: string; error?: string }> =>
    ipcRenderer.invoke("webview:checkIdentity", accountId),

  testProxy: (proxyUrl: string): Promise<{ ok: boolean; ip?: string; latencyMs?: number; error?: string }> =>
    ipcRenderer.invoke("proxy:test", proxyUrl),

  hibernateOthers: (keepAccountId?: string): Promise<{ ok: boolean; closed: number }> =>
    ipcRenderer.invoke("webview:hibernateOthers", keepAccountId),

  clearAccountData: (accountId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("webview:clearAccountData", accountId),

  onWebViewStatus: (cb: (status: WebViewStatus) => void): (() => void) => {
    const handler = (_ev: Electron.IpcRendererEvent, payload: WebViewStatus) => cb(payload);
    ipcRenderer.on("webview:status", handler);
    return () => ipcRenderer.removeListener("webview:status", handler);
  },

  sendPromptToAccount: (
    accountId: string,
    promptText: string,
    referenceFilePaths: string[]
  ): Promise<PromptRunResult> => ipcRenderer.invoke("agent:sendPrompt", accountId, promptText, referenceFilePaths),

  captureLatestFromAccount: (accountId: string): Promise<PromptRunResult> =>
    ipcRenderer.invoke("agent:captureLatest", accountId),

  pickFiles: (opts?: { title?: string; multiple?: boolean }): Promise<MediaAttachment[]> =>
    ipcRenderer.invoke("util:pickFiles", opts),

  copyClipboard: (text: string): Promise<{ ok: boolean }> => ipcRenderer.invoke("util:copyClipboard", text),

  saveTextFile: (defaultName: string, content: string): Promise<{ ok: boolean; filePath?: string }> =>
    ipcRenderer.invoke("util:saveTextFile", defaultName, content),

  downloadMedia: (
    accountId: string,
    mediaUrl: string,
    suggestedName: string
  ): Promise<{ ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke("util:downloadMedia", accountId, mediaUrl, suggestedName),

  isAndroid: false,
  syncGetStatus: () => ipcRenderer.invoke("sync:status"),
  syncStartServer: () => ipcRenderer.invoke("sync:startServer"),
  syncStopServer: () => ipcRenderer.invoke("sync:stopServer"),
  syncExportFile: () => ipcRenderer.invoke("sync:exportFile"),
  syncImportFile: () => ipcRenderer.invoke("sync:importFile"),
  syncPullLan: (hostPort: string, pin: string) => ipcRenderer.invoke("sync:pullLan", hostPort, pin),
  syncPushLan: (hostPort: string, pin: string) => ipcRenderer.invoke("sync:pushLan", hostPort, pin),
  onStateSynced: (cb: (nextState: AppState) => void): (() => void) => {
    const handler = (_ev: Electron.IpcRendererEvent, payload: AppState) => cb(payload);
    ipcRenderer.on("state:synced", handler);
    return () => ipcRenderer.removeListener("state:synced", handler);
  },
  clashImportSub: (urlOrYaml: string, maxNodes?: number) =>
    ipcRenderer.invoke("clash:importSub", urlOrYaml, maxNodes),
  clashGetStatus: () => ipcRenderer.invoke("clash:status"),
  clashStop: () => ipcRenderer.invoke("clash:stop"),
};

contextBridge.exposeInMainWorld("museApi", api);
