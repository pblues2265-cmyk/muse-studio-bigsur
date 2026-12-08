import "./styles.css";
import type { AppRuntime, MainTab } from "./app_context";
import { esc } from "./presets";
import {
  bindAccountModalEvents,
  bindAccountsTabEvents,
  renderAccountModal,
  renderAccountsTab,
} from "./view_accounts";
import {
  bindAutoPostTabEvents,
  bindSettingsTabEvents,
  renderAutoPostTab,
  renderSettingsTab,
} from "./view_autopost_settings";
import {
  bindGroupModalEvents,
  bindGroupsTabEvents,
  renderGroupModal,
  renderGroupsTab,
} from "./view_groups";
import {
  bindFlowBuilderModalEvents,
  bindHubTabEvents,
  bindRunFlowModalEvents,
  renderFlowBuilderModal,
  renderHubTab,
  renderRunFlowModal,
} from "./view_hub";
import { bindStudioTabEvents, renderStudioTab } from "./view_studio";
import { bindProxyTabEvents, renderProxyTab } from "./view_proxy";
import { ensureMuseApi } from "./android_bridge";

async function bootstrap(): Promise<void> {
  ensureMuseApi();
  const initialState = await window.museApi.getState();

  const rt: AppRuntime = {
    state: initialState,
    activeTab: "accounts",
    hubSubTab: "flows",
    selectedAccountId: initialState.accounts[0]?.id || null,
    selectedGroupId: initialState.groups[0]?.id || null,
    selectedJobId: initialState.studioJobs[0]?.id || null,
    webStatus: {
      accountId: null,
      url: "",
      title: "",
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      activeViewIds: [],
    },
    toastText: "",
    toastTimer: null,
    modal: null,
    render: () => renderApp(rt),
    persist: async () => {
      rt.state = await window.museApi.saveState(rt.state);
    },
    toast: (msg: string) => {
      rt.toastText = msg;
      if (rt.toastTimer) window.clearTimeout(rt.toastTimer);
      renderToastOnly(rt);
      rt.toastTimer = window.setTimeout(() => {
        rt.toastText = "";
        renderToastOnly(rt);
      }, 4000);
    },
    openAccountWeb: (accountId: string) => {
      rt.selectedAccountId = accountId;
      rt.activeTab = "accounts";
      rt.modal = null;
      rt.render();
    },
    openStudioJob: (jobId: string) => {
      rt.selectedJobId = jobId;
      rt.activeTab = "studio";
      rt.modal = null;
      rt.render();
    },
    syncWebViewVisibility: () => syncWebView(rt),
  };

  window.museApi.onStateSynced?.((nextState) => {
    rt.state = nextState;
    rt.toast("Data baru diterima dari sinkronisasi perangkat!");
    rt.render();
  });

  window.museApi.onWebViewStatus((status) => {
    rt.webStatus = status;
    // Update toolbar URL/buttons lightly without wiping typing focus in modals/other tabs
    if (rt.activeTab === "accounts" && !rt.modal) {
      const urlInput = document.getElementById("wv-url-input") as HTMLInputElement | null;
      if (urlInput && document.activeElement !== urlInput && status.url) {
        urlInput.value = status.url;
      }
      const backBtn = document.getElementById("wv-back") as HTMLButtonElement | null;
      const fwdBtn = document.getElementById("wv-fwd") as HTMLButtonElement | null;
      if (backBtn) backBtn.disabled = !status.canGoBack;
      if (fwdBtn) fwdBtn.disabled = !status.canGoForward;
      const ramEl = document.getElementById("rail-ram-count");
      if (ramEl) {
        ramEl.textContent = `${status.activeViewIds.length}/${rt.state.settings.maxActiveWebViews} tab aktif`;
      }
    }
  });

  window.addEventListener("resize", () => syncWebView(rt));

  rt.render();
}

function renderToastOnly(rt: AppRuntime): void {
  const existing = document.getElementById("toast-bar");
  if (!rt.toastText) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.textContent = rt.toastText;
  } else {
    const div = document.createElement("div");
    div.id = "toast-bar";
    div.className = "toast-bar";
    div.textContent = rt.toastText;
    document.body.appendChild(div);
  }
}

function syncWebView(rt: AppRuntime): void {
  if (rt.activeTab !== "accounts" || rt.modal !== null || !rt.selectedAccountId) {
    window.museApi.hideWebView().catch(() => {});
    return;
  }
  const host = document.getElementById("webview-host");
  if (!host) {
    window.museApi.hideWebView().catch(() => {});
    return;
  }
  const rect = host.getBoundingClientRect();
  if (rect.width < 50 || rect.height < 50) return;
  window.museApi
    .showWebView(rt.selectedAccountId, {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    })
    .catch(() => {});
}

function renderApp(rt: AppRuntime): void {
  const root = document.getElementById("app");
  if (!root) return;

  const navItems: Array<{ id: MainTab; label: string; count?: number }> = [
    { id: "accounts", label: "🌐 Akun & Web", count: rt.state.accounts.length },
    { id: "groups", label: "👥 Grup Tim (@Mention)", count: rt.state.groups.length },
    { id: "studio", label: "🎬 Studio (Preview/ACC)", count: rt.state.studioJobs.length },
    { id: "hub", label: "🚀 Hub Bisnis Gratis" },
    { id: "autopost", label: "📤 Auto-Post Multi-Akun", count: rt.state.autoPosts.filter((p) => p.status === "queued").length },
    { id: "proxy", label: "🛡 Proxy & Timezone", count: (rt.state.proxies || []).length },
    { id: "settings", label: "📱 Sync, Notif & RAM" },
  ];

  let mainContent = "";
  if (rt.activeTab === "accounts") mainContent = renderAccountsTab(rt);
  else if (rt.activeTab === "groups") mainContent = renderGroupsTab(rt);
  else if (rt.activeTab === "studio") mainContent = renderStudioTab(rt);
  else if (rt.activeTab === "hub") mainContent = renderHubTab(rt);
  else if (rt.activeTab === "autopost") mainContent = renderAutoPostTab(rt);
  else if (rt.activeTab === "proxy") mainContent = renderProxyTab(rt);
  else mainContent = renderSettingsTab(rt);

  let modalHtml = "";
  if (rt.modal?.kind === "account") modalHtml = renderAccountModal(rt, rt.modal.editId);
  else if (rt.modal?.kind === "group") modalHtml = renderGroupModal(rt, rt.modal.editId);
  else if (rt.modal?.kind === "flow") modalHtml = renderFlowBuilderModal(rt, rt.modal.editId);
  else if (rt.modal?.kind === "run-flow") modalHtml = renderRunFlowModal(rt, rt.modal.flowId);

  root.innerHTML = `
    <div class="app-shell">
      <nav class="nav-rail">
        <div class="brand-box">
          <div class="brand-title"><span class="brand-dot"></span> Muse Studio</div>
          <div class="brand-sub">Big Sur Edition · Chromium 138</div>
        </div>
        ${navItems
          .map(
            (n) => `
            <button class="nav-btn ${rt.activeTab === n.id ? "active" : ""}" data-nav-tab="${n.id}" type="button">
              <span>${n.label}</span>
              ${typeof n.count === "number" ? `<span class="nav-badge">${n.count}</span>` : ""}
            </button>
          `
          )
          .join("")}
        <div class="rail-footer">
          <div class="ram-pill">
            <div><strong>Mode Hemat RAM</strong></div>
            <div id="rail-ram-count">${rt.webStatus.activeViewIds.length}/${rt.state.settings.maxActiveWebViews} tab aktif</div>
          </div>
          <button class="btn btn-sm" id="rail-hibernate-btn" type="button">❄ Bebaskan RAM</button>
        </div>
      </nav>
      <main class="main-area">${mainContent}</main>
    </div>
    ${modalHtml}
  `;

  // Bind rail
  document.querySelectorAll<HTMLButtonElement>("[data-nav-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rt.activeTab = (btn.dataset.navTab as MainTab) || "accounts";
      rt.modal = null;
      rt.render();
    });
  });

  document.getElementById("rail-hibernate-btn")?.addEventListener("click", async () => {
    const keep = rt.activeTab === "accounts" ? rt.selectedAccountId || undefined : undefined;
    const res = await window.museApi.hibernateOthers(keep);
    rt.toast(`Hibernasi ${res.closed} tab selesai (sesi login tetap tersimpan!).`);
  });

  // Bind active tab
  if (rt.activeTab === "accounts") bindAccountsTabEvents(rt);
  else if (rt.activeTab === "groups") bindGroupsTabEvents(rt);
  else if (rt.activeTab === "studio") bindStudioTabEvents(rt);
  else if (rt.activeTab === "hub") bindHubTabEvents(rt);
  else if (rt.activeTab === "autopost") bindAutoPostTabEvents(rt);
  else if (rt.activeTab === "proxy") bindProxyTabEvents(rt);
  else bindSettingsTabEvents(rt);

  // Bind active modal
  if (rt.modal?.kind === "account") bindAccountModalEvents(rt, rt.modal.editId);
  else if (rt.modal?.kind === "group") bindGroupModalEvents(rt, rt.modal.editId);
  else if (rt.modal?.kind === "flow") bindFlowBuilderModalEvents(rt, rt.modal.editId);
  else if (rt.modal?.kind === "run-flow") bindRunFlowModalEvents(rt, rt.modal.flowId);

  if (rt.toastText) renderToastOnly(rt);

  // Sync native Chromium WebContentsView visibility & bounds
  requestAnimationFrame(() => syncWebView(rt));
}

bootstrap().catch((err) => {
  const root = document.getElementById("app");
  if (root) {
    root.innerHTML = `<div style="padding:24px;color:#fca5a5;">Gagal memulai Muse Studio: ${esc(String(err))}</div>`;
  }
});
