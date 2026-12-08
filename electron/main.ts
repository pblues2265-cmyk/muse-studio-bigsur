import fs from "fs";
import path from "path";
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  session,
  shell,
  WebContentsView,
} from "electron";
import { StateStore } from "./store";
import { ClashManager } from "./clash_manager";
import {
  exportFullSyncBundle,
  LanSyncServer,
  restoreCookiesFromBundle,
  type FullSyncBundle,
} from "./sync_server";
import type { AccountItem, AppState, PromptRunResult, WebViewStatus } from "./types";
import { captureLatestFromWebContents, runPromptInWebContents } from "./web_automation";

// Clean Chrome 138 macOS Intel User-Agent (no Electron/ token so Meta, Google, TikTok, Shopee login smoothly)
const CLEAN_CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

interface ManagedView {
  accountId: string;
  view: WebContentsView;
  lastTouched: number;
  proxyAuth?: { username: string; password: string };
}

let mainWindow: BrowserWindow | null = null;
let store: StateStore;

const managedViews = new Map<string, ManagedView>();
let visibleAccountId: string | null = null;
let currentBounds = { x: 0, y: 0, width: 0, height: 0 };
let isWebViewShown = false;

function parseProxyInput(raw: string): {
  proxyRules: string;
  auth?: { username: string; password: string };
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { proxyRules: "" };
  try {
    const withScheme = /^[a-z0-9+.-]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    const u = new URL(withScheme);
    const scheme = u.protocol.replace(":", "").toLowerCase();
    const hostPort = u.port ? `${u.hostname}:${u.port}` : u.hostname;
    const proxyRules = `${scheme}://${hostPort}`;
    if (u.username || u.password) {
      return {
        proxyRules,
        auth: {
          username: decodeURIComponent(u.username),
          password: decodeURIComponent(u.password),
        },
      };
    }
    return { proxyRules };
  } catch {
    return { proxyRules: trimmed };
  }
}

function getPartitionName(accountId: string): string {
  return `persist:acct-${accountId}`;
}

function emitWebViewStatus(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const activeViewIds = Array.from(managedViews.keys());
  if (!visibleAccountId || !managedViews.has(visibleAccountId)) {
    const payload: WebViewStatus = {
      accountId: visibleAccountId,
      url: "",
      title: "",
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      activeViewIds,
    };
    mainWindow.webContents.send("webview:status", payload);
    return;
  }
  const mv = managedViews.get(visibleAccountId)!;
  const wc = mv.view.webContents;
  if (wc.isDestroyed()) return;
  const payload: WebViewStatus = {
    accountId: visibleAccountId,
    url: wc.getURL(),
    title: wc.getTitle(),
    isLoading: wc.isLoading(),
    canGoBack: wc.navigationHistory.canGoBack(),
    canGoForward: wc.navigationHistory.canGoForward(),
    activeViewIds,
  };
  mainWindow.webContents.send("webview:status", payload);
}

function localeForTimezone(tz: string): { locale: string; acceptLang: string } {
  const t = (tz || "").toLowerCase();
  if (t.includes("america/toronto")) return { locale: "en-CA", acceptLang: "en-CA,en;q=0.9" };
  if (t.includes("america/")) return { locale: "en-US", acceptLang: "en-US,en;q=0.9" };
  if (t.includes("tokyo")) return { locale: "ja-JP", acceptLang: "ja-JP,ja;q=0.9,en;q=0.8" };
  if (t.includes("singapore")) return { locale: "en-SG", acceptLang: "en-SG,en;q=0.9" };
  if (t.includes("london")) return { locale: "en-GB", acceptLang: "en-GB,en;q=0.9" };
  return { locale: "id-ID", acceptLang: "id-ID,id;q=0.9,en;q=0.8" };
}

async function applySessionNetworkConfig(account: AccountItem): Promise<{
  auth?: { username: string; password: string };
}> {
  const ses = session.fromPartition(getPartitionName(account.id));
  const { acceptLang } = localeForTimezone(account.timezone);
  ses.setUserAgent(CLEAN_CHROME_UA, acceptLang);

  const parsed = parseProxyInput(account.proxy);
  if (parsed.proxyRules) {
    await ses.setProxy({
      proxyRules: parsed.proxyRules,
      proxyBypassRules: "localhost,127.0.0.1,<local>",
    });
  } else {
    await ses.setProxy({ mode: "system" });
  }
  // Force existing sockets to close so the new proxy IP takes effect immediately
  await ses.closeAllConnections().catch(() => {});
  return { auth: parsed.auth };
}

async function applyTimezoneOverride(wc: Electron.WebContents, timezone: string): Promise<void> {
  const tz = (timezone || "").trim();
  if (!tz || wc.isDestroyed()) return;
  const { locale } = localeForTimezone(tz);
  try {
    if (!wc.debugger.isAttached()) {
      wc.debugger.attach("1.3");
    }
    // IMPORTANT: Keep CDP attached! Detaching immediately resets Emulation overrides back to OS timezone.
    await wc.debugger.sendCommand("Emulation.setTimezoneOverride", { timezoneId: tz });
    await wc.debugger.sendCommand("Emulation.setLocaleOverride", { locale }).catch(() => {});
  } catch {
    // non-fatal
  }
}

function enforceRamLimit(keepAccountId: string): void {
  const maxViews = Math.max(1, Math.min(8, store.get().settings.maxActiveWebViews || 2));
  if (managedViews.size <= maxViews) return;

  const candidates = Array.from(managedViews.values())
    .filter((mv) => mv.accountId !== keepAccountId)
    .sort((a, b) => a.lastTouched - b.lastTouched);

  while (managedViews.size > maxViews && candidates.length > 0) {
    const oldest = candidates.shift()!;
    destroyManagedView(oldest.accountId);
  }
}

function destroyManagedView(accountId: string): void {
  const mv = managedViews.get(accountId);
  if (!mv) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.contentView.removeChildView(mv.view);
    } catch {
      // ignore
    }
  }
  try {
    if (!mv.view.webContents.isDestroyed()) {
      mv.view.webContents.close({ waitForBeforeUnload: false });
    }
  } catch {
    // ignore
  }
  managedViews.delete(accountId);
  if (visibleAccountId === accountId) {
    visibleAccountId = null;
  }
}

async function getOrCreateAccountView(account: AccountItem): Promise<ManagedView> {
  const existing = managedViews.get(account.id);
  if (existing && !existing.view.webContents.isDestroyed()) {
    existing.lastTouched = Date.now();
    return existing;
  }

  enforceRamLimit(account.id);
  const { auth } = await applySessionNetworkConfig(account);

  const view = new WebContentsView({
    webPreferences: {
      partition: getPartitionName(account.id),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  const wc = view.webContents;
  wc.setUserAgent(CLEAN_CHROME_UA);
  wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");

  // Handle popups (e.g., Google OAuth / Meta login popups) in the same isolated partition!
  wc.setWindowOpenHandler(({ url }) => {
    if (
      /^https?:\/\/(accounts\.google\.com|www\.facebook\.com|m\.facebook\.com|auth\.meta\.com|www\.meta\.com|appleid\.apple\.com)/i.test(
        url
      )
    ) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            partition: getPartitionName(account.id),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    // Load regular target=_blank links inside the same view so user never loses context
    if (/^https?:\/\//i.test(url)) {
      wc.loadURL(url).catch(() => {});
    }
    return { action: "deny" };
  });

  const mv: ManagedView = {
    accountId: account.id,
    view,
    lastTouched: Date.now(),
    proxyAuth: auth,
  };

  wc.on("login", (event, _details, authInfo, callback) => {
    if (authInfo.isProxy && mv.proxyAuth) {
      event.preventDefault();
      callback(mv.proxyAuth.username, mv.proxyAuth.password);
    }
  });

  wc.on("did-start-loading", () => emitWebViewStatus());
  wc.on("did-stop-loading", () => {
    if (account.timezone) {
      applyTimezoneOverride(wc, account.timezone).catch(() => {});
    }
    emitWebViewStatus();
  });
  wc.on("did-navigate", () => emitWebViewStatus());
  wc.on("did-navigate-in-page", () => emitWebViewStatus());
  wc.on("page-title-updated", () => emitWebViewStatus());

  managedViews.set(account.id, mv);

  if (account.timezone) {
    await applyTimezoneOverride(wc, account.timezone);
  }

  const targetUrl = account.url || "https://muse.ai/";
  wc.loadURL(targetUrl).catch(() => {});

  return mv;
}

function attachViewToBounds(accountId: string | null): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // Hide all views first
  for (const mv of managedViews.values()) {
    try {
      mainWindow.contentView.removeChildView(mv.view);
    } catch {
      // ignore
    }
  }

  if (!isWebViewShown || !accountId || currentBounds.width < 50 || currentBounds.height < 50) {
    emitWebViewStatus();
    return;
  }

  const mv = managedViews.get(accountId);
  if (!mv || mv.view.webContents.isDestroyed()) {
    emitWebViewStatus();
    return;
  }

  mv.lastTouched = Date.now();
  mainWindow.contentView.addChildView(mv.view);
  mv.view.setBounds({
    x: Math.round(currentBounds.x),
    y: Math.round(currentBounds.y),
    width: Math.round(currentBounds.width),
    height: Math.round(currentBounds.height),
  });
  emitWebViewStatus();
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    title: "Muse Studio — Multi-Agent & Hub Bisnis (Big Sur)",
    backgroundColor: "#0e1117",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.on("closed", () => {
    for (const id of Array.from(managedViews.keys())) {
      destroyManagedView(id);
    }
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle("state:get", () => store.get());

  ipcMain.handle("state:save", (_ev, next: AppState) => {
    return store.set(next);
  });

  ipcMain.handle("webview:show", async (_ev, accountId: string, bounds: { x: number; y: number; width: number; height: number }) => {
    const account = store.get().accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false, error: "Akun tidak ditemukan" };
    currentBounds = bounds;
    isWebViewShown = true;
    visibleAccountId = accountId;
    await getOrCreateAccountView(account);
    attachViewToBounds(accountId);
    return { ok: true };
  });

  ipcMain.handle("webview:setBounds", (_ev, bounds: { x: number; y: number; width: number; height: number }) => {
    currentBounds = bounds;
    if (isWebViewShown && visibleAccountId) {
      const mv = managedViews.get(visibleAccountId);
      if (mv && !mv.view.webContents.isDestroyed()) {
        mv.view.setBounds({
          x: Math.round(bounds.x),
          y: Math.round(bounds.y),
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        });
      }
    }
    return { ok: true };
  });

  ipcMain.handle("webview:hide", () => {
    isWebViewShown = false;
    attachViewToBounds(null);
    return { ok: true };
  });

  ipcMain.handle("webview:nav", async (_ev, action: "back" | "forward" | "reload" | "home" | "goto" | "devtools", value?: string) => {
    if (!visibleAccountId) return { ok: false };
    const mv = managedViews.get(visibleAccountId);
    if (!mv || mv.view.webContents.isDestroyed()) return { ok: false };
    const wc = mv.view.webContents;
    const acc = store.get().accounts.find((a) => a.id === visibleAccountId);
    if (action === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if (action === "reload") wc.reload();
    else if (action === "home" && acc) wc.loadURL(acc.url).catch(() => {});
    else if (action === "goto" && value) {
      const nextUrl = /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
      wc.loadURL(nextUrl).catch(() => {});
    } else if (action === "devtools") {
      wc.openDevTools({ mode: "detach" });
    }
    emitWebViewStatus();
    return { ok: true };
  });

  ipcMain.handle("webview:applyAccountConfig", async (_ev, accountId: string) => {
    const account = store.get().accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false };
    const { auth } = await applySessionNetworkConfig(account);
    const mv = managedViews.get(accountId);
    if (mv && !mv.view.webContents.isDestroyed()) {
      mv.proxyAuth = auth;
      if (account.timezone) {
        await applyTimezoneOverride(mv.view.webContents, account.timezone);
      }
      mv.view.webContents.reloadIgnoringCache();
    }
    return { ok: true };
  });

  ipcMain.handle("webview:checkIdentity", async (_ev, accountId: string) => {
    const account = store.get().accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false, error: "Akun tidak ditemukan" };
    try {
      const ses = session.fromPartition(getPartitionName(account.id));
      let ip = "-";
      let country = "-";
      try {
        const resp = await ses.fetch("https://ipwho.is/");
        if (resp.ok) {
          const j = (await resp.json()) as { ip?: string; country?: string; city?: string };
          ip = j.ip || "-";
          country = [j.city, j.country].filter(Boolean).join(", ") || "-";
        }
      } catch {
        const resp2 = await ses.fetch("https://api.ipify.org?format=json");
        if (resp2.ok) {
          const j2 = (await resp2.json()) as { ip?: string };
          ip = j2.ip || "-";
        }
      }

      let browserTz = account.timezone || "-";
      const mv = managedViews.get(accountId);
      if (mv && !mv.view.webContents.isDestroyed()) {
        try {
          browserTz = await mv.view.webContents.executeJavaScript(
            "Intl.DateTimeFormat().resolvedOptions().timeZone"
          );
        } catch {
          // ignore
        }
      }
      return { ok: true, ip, country, browserTz, proxy: account.proxy || "Langsung (Mac)" };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("proxy:test", async (_ev, proxyUrl: string) => {
    const started = Date.now();
    try {
      const ses = session.fromPartition(`temp-proxy-test-${Date.now()}`);
      const parsed = parseProxyInput(proxyUrl);
      if (parsed.proxyRules) {
        await ses.setProxy({ proxyRules: parsed.proxyRules });
      } else {
        await ses.setProxy({ mode: "direct" });
      }
      const resp = await ses.fetch("https://api.ipify.org?format=json");
      if (!resp.ok) {
        return { ok: false, error: `HTTP ${resp.status}` };
      }
      const data = (await resp.json()) as { ip?: string };
      return {
        ok: true,
        ip: data.ip || "Terhubung",
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("webview:hibernateOthers", (_ev, keepAccountId?: string) => {
    let closed = 0;
    for (const id of Array.from(managedViews.keys())) {
      if (id !== keepAccountId) {
        destroyManagedView(id);
        closed++;
      }
    }
    emitWebViewStatus();
    return { ok: true, closed };
  });

  ipcMain.handle("webview:clearAccountData", async (_ev, accountId: string) => {
    destroyManagedView(accountId);
    const ses = session.fromPartition(getPartitionName(accountId));
    await ses.clearStorageData();
    await ses.clearCache();
    emitWebViewStatus();
    return { ok: true };
  });

  ipcMain.handle(
    "agent:sendPrompt",
    async (
      _ev,
      accountId: string,
      promptText: string,
      referenceFilePaths: string[]
    ): Promise<PromptRunResult> => {
      const account = store.get().accounts.find((a) => a.id === accountId);
      if (!account) {
        return { ok: false, text: "", media: [], error: "Akun agen tidak ditemukan." };
      }
      const mv = await getOrCreateAccountView(account);
      const timeoutSec = store.get().settings.responseTimeoutSec || 90;
      const result = await runPromptInWebContents(
        mv.view.webContents,
        promptText,
        referenceFilePaths || [],
        timeoutSec
      );
      emitWebViewStatus();
      return result;
    }
  );

  ipcMain.handle("agent:captureLatest", async (_ev, accountId: string): Promise<PromptRunResult> => {
    const account = store.get().accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false, text: "", media: [], error: "Akun tidak ditemukan." };
    const mv = await getOrCreateAccountView(account);
    return captureLatestFromWebContents(mv.view.webContents);
  });

  ipcMain.handle("util:pickFiles", async (_ev, opts?: { title?: string; filters?: Electron.FileFilter[]; multiple?: boolean }) => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: opts?.title || "Pilih Foto Referensi / Screenshot / Media",
      properties: opts?.multiple === false ? ["openFile"] : ["openFile", "multiSelections"],
      filters: opts?.filters || [
        { name: "Gambar & Video", extensions: ["png", "jpg", "jpeg", "webp", "gif", "mp4", "mov", "webm"] },
        { name: "Semua File", extensions: ["*"] },
      ],
    });
    if (res.canceled) return [];
    return res.filePaths.map((p) => {
      const ext = path.extname(p).toLowerCase();
      const kind = [".mp4", ".mov", ".webm", ".mkv"].includes(ext)
        ? "video"
        : [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)
          ? "image"
          : "file";
      return {
        kind,
        name: path.basename(p),
        localPath: p,
        url: `file://${encodeURI(p)}`,
      };
    });
  });

  ipcMain.handle("util:copyClipboard", (_ev, text: string) => {
    clipboard.writeText(text || "");
    return { ok: true };
  });

  ipcMain.handle("util:saveTextFile", async (_ev, defaultName: string, content: string) => {
    if (!mainWindow) return { ok: false };
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.join(app.getPath("downloads"), defaultName),
    });
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, content, "utf-8");
    if (res.filePath.endsWith(".sh")) {
      try {
        fs.chmodSync(res.filePath, 0o755);
      } catch {
        // ignore
      }
    }
    shell.showItemInFolder(res.filePath);
    return { ok: true, filePath: res.filePath };
  });

  ipcMain.handle("util:downloadMedia", async (_ev, accountId: string, mediaUrl: string, suggestedName: string) => {
    try {
      const dir = path.join(app.getPath("downloads"), "MuseStudio");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const safeName = `${Date.now()}-${(suggestedName || "media.bin").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const targetPath = path.join(dir, safeName);

      if (mediaUrl.startsWith("data:")) {
        const idx = mediaUrl.indexOf(",");
        const base64 = mediaUrl.slice(idx + 1);
        fs.writeFileSync(targetPath, Buffer.from(base64, "base64"));
        shell.showItemInFolder(targetPath);
        return { ok: true, filePath: targetPath };
      }

      const ses = session.fromPartition(getPartitionName(accountId));
      const resp = await ses.fetch(mediaUrl);
      if (!resp.ok) {
        return { ok: false, error: `HTTP ${resp.status}` };
      }
      const arrBuf = await resp.arrayBuffer();
      fs.writeFileSync(targetPath, Buffer.from(arrBuf));
      shell.showItemInFolder(targetPath);
      return { ok: true, filePath: targetPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  const lanSync = new LanSyncServer();

  const applyImportedBundle = async (bundle: FullSyncBundle): Promise<{ accounts: number; cookies: number }> => {
    store.set(bundle.state);
    const restoredCookies = await restoreCookiesFromBundle(bundle);
    for (const acc of bundle.state.accounts) {
      await applySessionNetworkConfig(acc).catch(() => {});
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("state:synced", bundle.state);
    }
    return { accounts: bundle.state.accounts.length, cookies: restoredCookies };
  };

  ipcMain.handle("sync:status", () => lanSync.getStatus());

  ipcMain.handle("sync:startServer", async () => {
    try {
      const status = await lanSync.start(
        () => store.get(),
        async (bundle) => {
          await applyImportedBundle(bundle);
        }
      );
      return { ok: true, status };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err), status: lanSync.getStatus() };
    }
  });

  ipcMain.handle("sync:stopServer", () => {
    return { ok: true, status: lanSync.stop() };
  });

  ipcMain.handle("sync:exportFile", async () => {
    if (!mainWindow) return { ok: false, error: "Window tidak siap" };
    const bundle = await exportFullSyncBundle(store.get());
    const res = await dialog.showSaveDialog(mainWindow, {
      title: "Export File Sinkronisasi Lengkap (Akun + Cookie + Proxy + Timezone + Semua Data)",
      defaultPath: path.join(app.getPath("downloads"), "MuseStudio-FullSync.msync.json"),
      filters: [{ name: "Muse Studio Sync Bundle", extensions: ["json"] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, JSON.stringify(bundle), "utf-8");
    shell.showItemInFolder(res.filePath);
    const totalCookies = Object.values(bundle.accountCookies).reduce((acc, l) => acc + l.length, 0);
    return { ok: true, filePath: res.filePath, accounts: bundle.state.accounts.length, cookies: totalCookies };
  });

  ipcMain.handle("sync:importFile", async () => {
    if (!mainWindow) return { ok: false, error: "Window tidak siap" };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: "Pilih File Sinkronisasi Muse Studio (.msync.json)",
      properties: ["openFile"],
      filters: [{ name: "Muse Studio Sync Bundle", extensions: ["json"] }],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false };
    try {
      const raw = fs.readFileSync(res.filePaths[0], "utf-8");
      const bundle = JSON.parse(raw) as FullSyncBundle;
      if (!bundle || !bundle.state) return { ok: false, error: "File bukan bundle Muse Studio yang valid." };
      const stats = await applyImportedBundle(bundle);
      return { ok: true, state: store.get(), ...stats };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("sync:pullLan", async (_ev, hostPort: string, pin: string) => {
    try {
      const base = /^https?:\/\//i.test(hostPort.trim()) ? hostPort.trim() : `http://${hostPort.trim()}`;
      const resp = await fetch(`${base.replace(/\/$/, "")}/api/sync?pin=${encodeURIComponent(pin.trim())}`);
      if (!resp.ok) {
        const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
        return { ok: false, error: errText };
      }
      const bundle = (await resp.json()) as FullSyncBundle;
      const stats = await applyImportedBundle(bundle);
      return { ok: true, state: store.get(), ...stats };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("sync:pushLan", async (_ev, hostPort: string, pin: string) => {
    try {
      const base = /^https?:\/\//i.test(hostPort.trim()) ? hostPort.trim() : `http://${hostPort.trim()}`;
      const bundle = await exportFullSyncBundle(store.get());
      const resp = await fetch(`${base.replace(/\/$/, "")}/api/sync?pin=${encodeURIComponent(pin.trim())}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Sync-Pin": pin.trim() },
        body: JSON.stringify(bundle),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
        return { ok: false, error: errText };
      }
      return { ok: true, accounts: bundle.state.accounts.length };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("clash:status", () => clashManager.getStatus());

  ipcMain.handle("clash:importSub", async (_ev, urlOrYaml: string, maxNodes?: number) => {
    return clashManager.importSubscription(urlOrYaml, maxNodes ?? 15);
  });

  ipcMain.handle("clash:stop", () => {
    clashManager.stop();
    return { ok: true, status: clashManager.getStatus() };
  });
}

let clashManager: ClashManager;

// Optimize Chromium flags for MacBook Pro 2013 (Intel Big Sur) low-RAM stability
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("enable-gpu-rasterization");

app.whenReady().then(() => {
  store = new StateStore();
  clashManager = new ClashManager();
  clashManager.autoStartIfConfigured();
  registerIpcHandlers();
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("before-quit", () => {
  clashManager?.stop();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
