import type { AppRuntime } from "./app_context";
import { esc, getPreset, PLATFORM_PRESETS, roleLabel, TIMEZONE_PRESETS, uid } from "./presets";
import type { AccountItem, AccountRole, PlatformPresetId } from "./types";

let filterRole: "all" | AccountRole = "all";

export function renderAccountsTab(rt: AppRuntime): string {
  const accounts = rt.state.accounts;
  const filtered = filterRole === "all" ? accounts : accounts.filter((a) => a.role === filterRole);
  const selected = accounts.find((a) => a.id === rt.selectedAccountId) || null;
  const activeIds = new Set(rt.webStatus.activeViewIds || []);

  const listHtml =
    filtered.length === 0
      ? `<div class="empty-state" style="padding:18px;">
           <div style="font-weight:700;color:var(--text);margin-bottom:6px;">Belum ada akun</div>
           <div class="subtext">Klik <strong>+ Akun</strong> untuk menambah Muse, Google AI Pro, YouTube, FB, TikTok, atau Shopee (jumlah bebas, tidak terbatas).</div>
         </div>`
      : filtered
          .map((acc) => {
            const preset = getPreset(acc.platform);
            const isSelected = acc.id === rt.selectedAccountId;
            const isLoaded = activeIds.has(acc.id);
            return `
              <div class="acct-card ${isSelected ? "active" : ""}" data-acct-select="${esc(acc.id)}">
                <div class="acct-row-top">
                  <div class="acct-name">${esc(acc.alias)}</div>
                  <span class="chip ${isLoaded ? "green" : ""}">${isLoaded ? "Aktif" : "Tersimpan"}</span>
                </div>
                <div class="acct-meta">
                  <span class="chip blue">${esc(preset.shortName)}</span>
                  <span>${esc(roleLabel(acc.role))}</span>
                  ${acc.proxy ? `<span class="chip purple">Proxy</span>` : ""}
                </div>
                <div class="row-flex" style="margin-top:6px;">
                  <button class="btn btn-sm" data-acct-edit="${esc(acc.id)}" type="button">Edit</button>
                  <button class="btn btn-sm btn-danger" data-acct-del="${esc(acc.id)}" type="button">Hapus</button>
                </div>
              </div>
            `;
          })
          .join("");

  const toolbarHtml = selected
    ? `
      <div class="webview-toolbar">
        <button class="btn btn-sm" id="wv-back" ${rt.webStatus.canGoBack ? "" : "disabled"} type="button" title="Kembali">◀</button>
        <button class="btn btn-sm" id="wv-fwd" ${rt.webStatus.canGoForward ? "" : "disabled"} type="button" title="Maju">▶</button>
        <button class="btn btn-sm" id="wv-reload" type="button" title="Muat ulang">↻</button>
        <button class="btn btn-sm" id="wv-home" type="button" title="Beranda akun">⌂</button>
        <input id="wv-url-input" class="url-input" value="${esc(rt.webStatus.url || selected.url)}" />
        <span class="chip ${rt.webStatus.isLoading ? "amber" : "green"}">${rt.webStatus.isLoading ? "Memuat..." : "Chromium 138"}</span>
        ${selected.timezone ? `<span class="chip">${esc(selected.timezone)}</span>` : ""}
        <button class="btn btn-sm" id="wv-check-id" type="button" title="Cek IP publik & Timezone asli yang terbaca di tab akun ini">🌐 Cek IP &amp; TZ</button>
        <button class="btn btn-sm" id="wv-capture" type="button" title="Salin jawaban terakhir di halaman ini">📋 Ambil Teks</button>
        <button class="btn btn-sm" id="wv-devtools" type="button" title="DevTools">⚙</button>
      </div>
    `
    : `
      <div class="webview-toolbar">
        <span class="subtext" style="margin:0;">Pilih akun di sebelah kiri untuk membuka sesi Chromium terisolasi (login tersimpan permanen di disk).</span>
      </div>
    `;

  const hostEmptyHtml = selected
    ? `<div class="subtext">Memuat sesi terisolasi untuk <strong>${esc(selected.alias)}</strong>...</div>`
    : `
      <div class="empty-state">
        <h2>Sesi Chromium Terisolasi per Akun</h2>
        <p>Setiap akun punya penyimpanan cookie &amp; login sendiri di disk. Refresh atau restart aplikasi <strong>tidak akan membuat sesi habis</strong>, dan login Muse / Meta AI / Google Pro berjalan mulus di MacBook Pro 2013 Big Sur.</p>
        <div class="row-flex" style="justify-content:center;margin-top:14px;">
          <button class="btn btn-primary" id="btn-add-account-empty" type="button">+ Tambah Akun Baru</button>
          <button class="btn" id="btn-install-presets-empty" type="button">⚡ Pasang Paket Akun Gratis (Muse + Gemini + Sosmed)</button>
        </div>
      </div>
    `;

  return `
    <div class="split-view">
      <aside class="account-sidebar">
        <div class="pane-header">
          <div class="pane-title">Akun (${accounts.length})</div>
          <div class="row-flex">
            <button class="btn btn-sm btn-primary" id="btn-add-account" type="button">+ Akun</button>
          </div>
        </div>
        <div style="padding:8px 10px;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:6px;">
          <select id="acct-filter-role" class="select">
            <option value="all" ${filterRole === "all" ? "selected" : ""}>Semua Peran (${accounts.length})</option>
            <option value="muse_video" ${filterRole === "muse_video" ? "selected" : ""}>Muse Video</option>
            <option value="muse_text" ${filterRole === "muse_text" ? "selected" : ""}>Muse Teks</option>
            <option value="google_pro" ${filterRole === "google_pro" ? "selected" : ""}>Google AI Pro</option>
            <option value="publisher" ${filterRole === "publisher" ? "selected" : ""}>Kanal Posting / Toko</option>
          </select>
          <button class="btn btn-sm" id="btn-install-presets" type="button">⚡ Pasang Preset Kanal Gratis</button>
        </div>
        <div class="scroll-list">${listHtml}</div>
      </aside>
      <section class="webview-pane">
        ${toolbarHtml}
        <div id="webview-host" class="webview-host">${hostEmptyHtml}</div>
      </section>
    </div>
  `;
}

export function bindAccountsTabEvents(rt: AppRuntime): void {
  const openAdd = () => {
    rt.modal = { kind: "account" };
    rt.render();
  };

  document.getElementById("btn-add-account")?.addEventListener("click", openAdd);
  document.getElementById("btn-add-account-empty")?.addEventListener("click", openAdd);

  const installPresets = async () => {
    const starter: Array<{ alias: string; platform: PlatformPresetId; role: AccountRole }> = [
      { alias: "Muse Video 1", platform: "muse", role: "muse_video" },
      { alias: "Muse Teks 1", platform: "muse", role: "muse_text" },
      { alias: "Google AI Pro 1", platform: "gemini", role: "google_pro" },
      { alias: "YouTube Studio 1", platform: "youtube_studio", role: "publisher" },
      { alias: "Meta FB/IG Suite 1", platform: "meta_suite", role: "publisher" },
      { alias: "TikTok Studio 1", platform: "tiktok_studio", role: "publisher" },
      { alias: "Shopee Seller 1", platform: "shopee_seller", role: "publisher" },
      { alias: "Lynk.id Toko 1", platform: "lynk_id", role: "publisher" },
    ];
    let added = 0;
    const now = Date.now();
    for (const item of starter) {
      if (rt.state.accounts.some((a) => a.alias.toLowerCase() === item.alias.toLowerCase())) continue;
      const preset = getPreset(item.platform);
      rt.state.accounts.push({
        id: uid("acct"),
        alias: item.alias,
        platform: item.platform,
        url: preset.defaultUrl,
        role: item.role,
        proxy: "",
        timezone: rt.state.settings.defaultTimezone || "Asia/Jakarta",
        notes: "",
        createdAt: now,
        lastUsedAt: now,
      });
      added++;
    }
    if (added > 0 && !rt.selectedAccountId && rt.state.accounts.length > 0) {
      rt.selectedAccountId = rt.state.accounts[0].id;
    }
    await rt.persist();
    rt.toast(added > 0 ? `${added} preset akun gratis ditambahkan. Anda bebas tambah akun sebanyak apa pun!` : "Semua preset dasar sudah ada.");
    rt.render();
  };

  document.getElementById("btn-install-presets")?.addEventListener("click", installPresets);
  document.getElementById("btn-install-presets-empty")?.addEventListener("click", installPresets);

  document.getElementById("acct-filter-role")?.addEventListener("change", (ev) => {
    filterRole = (ev.target as HTMLSelectElement).value as "all" | AccountRole;
    rt.render();
  });

  document.querySelectorAll<HTMLElement>("[data-acct-select]").forEach((card) => {
    card.addEventListener("click", (ev) => {
      if ((ev.target as HTMLElement).closest("button")) return;
      const id = card.dataset.acctSelect;
      if (!id) return;
      rt.selectedAccountId = id;
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-acct-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rt.modal = { kind: "account", editId: btn.dataset.acctEdit };
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-acct-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.acctDel;
      if (!id) return;
      const acc = rt.state.accounts.find((a) => a.id === id);
      if (!acc) return;
      if (!confirm(`Hapus akun "${acc.alias}" dan bersihkan sesi loginnya?`)) return;
      await window.museApi.clearAccountData(id);
      rt.state.accounts = rt.state.accounts.filter((a) => a.id !== id);
      if (rt.selectedAccountId === id) {
        rt.selectedAccountId = rt.state.accounts[0]?.id || null;
      }
      await rt.persist();
      rt.toast(`Akun "${acc.alias}" dihapus.`);
      rt.render();
    });
  });

  document.getElementById("wv-back")?.addEventListener("click", () => window.museApi.navWebView("back"));
  document.getElementById("wv-fwd")?.addEventListener("click", () => window.museApi.navWebView("forward"));
  document.getElementById("wv-reload")?.addEventListener("click", () => window.museApi.navWebView("reload"));
  document.getElementById("wv-home")?.addEventListener("click", () => window.museApi.navWebView("home"));
  document.getElementById("wv-devtools")?.addEventListener("click", () => window.museApi.navWebView("devtools"));

  document.getElementById("wv-url-input")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      const val = (ev.target as HTMLInputElement).value.trim();
      if (val) window.museApi.navWebView("goto", val);
    }
  });

  document.getElementById("wv-check-id")?.addEventListener("click", async () => {
    if (!rt.selectedAccountId) return;
    rt.toast("Mengecek IP publik & Timezone browser akun ini...");
    const res = await window.museApi.checkAccountIdentity(rt.selectedAccountId);
    if (res.ok) {
      rt.toast(`IP: ${res.ip} (${res.country}) • TZ Browser: ${res.browserTz} • Proxy: ${res.proxy}`);
    } else {
      rt.toast(`Gagal cek IP: ${res.error}`);
    }
  });

  document.getElementById("wv-capture")?.addEventListener("click", async () => {
    if (!rt.selectedAccountId) return;
    const res = await window.museApi.captureLatestFromAccount(rt.selectedAccountId);
    if (res.ok && res.text) {
      await window.museApi.copyClipboard(res.text);
      rt.toast("Jawaban terakhir dari halaman web disalin ke clipboard!");
    } else {
      rt.toast(res.error || "Belum ada teks jawaban yang terdeteksi di halaman ini.");
    }
  });
}

export function renderAccountModal(rt: AppRuntime, editId?: string): string {
  const existing = editId ? rt.state.accounts.find((a) => a.id === editId) : null;
  const platform: PlatformPresetId = existing ? existing.platform : "";
  const preset = getPreset(platform);
  const role: AccountRole = existing ? existing.role : "";
  const tz = existing?.timezone || rt.state.settings.defaultTimezone || "Asia/Jakarta";

  return `
    <div class="modal-backdrop">
      <div class="modal-box">
        <div class="row-between" style="margin-bottom:12px;">
          <h3 style="margin:0;">${existing ? "Edit Akun" : "Tambah Akun Baru (Unlimited)"}</h3>
          <button class="btn btn-sm" id="modal-close-btn" type="button">✕</button>
        </div>

        <div class="field-group">
          <label class="field-label">Platform / Layanan Gratis (boleh dikosongkan untuk diatur nanti)</label>
          <select id="acct-form-platform" class="select">
            <option value="" ${platform === "" ? "selected" : ""}>-- Kosong (Atur Nanti) --</option>
            ${PLATFORM_PRESETS.map(
              (p) => `<option value="${esc(p.id)}" ${p.id === platform ? "selected" : ""}>${esc(p.name)} — ${esc(p.hint)}</option>`
            ).join("")}
          </select>
        </div>

        <div class="field-group">
          <label class="field-label">Nama / Alias Akun (contoh: Muse Video 1, YT Channel Bisnis 2)</label>
          <input id="acct-form-alias" class="input" value="${esc(existing?.alias || "")}" placeholder="Muse Video 1" />
        </div>

        <div class="field-group">
          <label class="field-label">URL Masuk</label>
          <input id="acct-form-url" class="input" value="${esc(existing?.url || preset.defaultUrl || "https://muse.ai/")}" placeholder="https://muse.ai/" />
        </div>

        <div class="field-group">
          <label class="field-label">Peran di Hub Bisnis &amp; Studio (boleh dikosongkan untuk diatur nanti)</label>
          <select id="acct-form-role" class="select">
            <option value="" ${role === "" ? "selected" : ""}>-- Kosong (Atur Nanti) --</option>
            <option value="muse_video" ${role === "muse_video" ? "selected" : ""}>Muse Video (Bisa Generate Video)</option>
            <option value="muse_text" ${role === "muse_text" ? "selected" : ""}>Muse Teks (Script, SEO, Listing)</option>
            <option value="google_pro" ${role === "google_pro" ? "selected" : ""}>Google AI Pro (Vision Screenshot, Riset, Desain)</option>
            <option value="publisher" ${role === "publisher" ? "selected" : ""}>Kanal Posting / Toko (YT, FB, IG, TikTok, Shopee, Lynk)</option>
          </select>
        </div>

        <div class="field-group">
          <label class="field-label">Proxy / VPN Khusus Akun Ini (opsional, kosongkan jika pakai jaringan Mac)</label>
          <input id="acct-form-proxy" class="input" value="${esc(existing?.proxy || "")}" placeholder="http://127.0.0.1:17891 atau socks5://user:pass@ip:port" />
        </div>

        <div class="field-group">
          <label class="field-label">Zona Waktu (Timezone)</label>
          <select id="acct-form-tz" class="select">
            ${TIMEZONE_PRESETS.map(
              (z) => `<option value="${esc(z.id)}" ${z.id === tz ? "selected" : ""}>${esc(z.label)}</option>`
            ).join("")}
          </select>
        </div>

        <div class="row-between" style="margin-top:14px;">
          ${existing ? `<button class="btn btn-danger btn-sm" id="acct-form-reset-session" type="button">Reset Cookie/Login</button>` : `<span></span>`}
          <div class="row-flex">
            <button class="btn" id="modal-cancel-btn" type="button">Batal</button>
            <button class="btn btn-primary" id="acct-form-save" type="button">Simpan Akun</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindAccountModalEvents(rt: AppRuntime, editId?: string): void {
  const close = () => {
    rt.modal = null;
    rt.render();
  };
  document.getElementById("modal-close-btn")?.addEventListener("click", close);
  document.getElementById("modal-cancel-btn")?.addEventListener("click", close);

  document.getElementById("acct-form-platform")?.addEventListener("change", (ev) => {
    const pid = (ev.target as HTMLSelectElement).value as PlatformPresetId;
    if (!pid) return;
    const p = getPreset(pid);
    const urlEl = document.getElementById("acct-form-url") as HTMLInputElement | null;
    const roleEl = document.getElementById("acct-form-role") as HTMLSelectElement | null;
    const aliasEl = document.getElementById("acct-form-alias") as HTMLInputElement | null;
    if (urlEl && p.defaultUrl) urlEl.value = p.defaultUrl;
    if (roleEl && !roleEl.value) roleEl.value = p.defaultRole;
    if (aliasEl && !aliasEl.value.trim()) {
      const count = rt.state.accounts.filter((a) => a.platform === pid).length + 1;
      aliasEl.value = `${p.shortName} ${count}`;
    }
  });

  document.getElementById("acct-form-reset-session")?.addEventListener("click", async () => {
    if (!editId) return;
    if (!confirm("Hapus semua cookie & sesi login akun ini?")) return;
    await window.museApi.clearAccountData(editId);
    rt.toast("Sesi akun di-reset. Silakan login ulang.");
  });

  document.getElementById("acct-form-save")?.addEventListener("click", async () => {
    const platform = (document.getElementById("acct-form-platform") as HTMLSelectElement).value as PlatformPresetId;
    const preset = getPreset(platform);
    const aliasRaw = (document.getElementById("acct-form-alias") as HTMLInputElement).value.trim();
    const url = (document.getElementById("acct-form-url") as HTMLInputElement).value.trim() || preset.defaultUrl || "https://muse.ai/";
    const role = (document.getElementById("acct-form-role") as HTMLSelectElement).value as AccountRole;
    const proxy = (document.getElementById("acct-form-proxy") as HTMLInputElement).value.trim();
    const timezone = (document.getElementById("acct-form-tz") as HTMLSelectElement).value;

    const alias = aliasRaw || `${preset.shortName || "Akun"} ${rt.state.accounts.length + 1}`;
    const now = Date.now();

    if (editId) {
      const target = rt.state.accounts.find((a) => a.id === editId);
      if (target) {
        target.platform = platform;
        target.alias = alias;
        target.url = url;
        target.role = role;
        target.proxy = proxy;
        target.timezone = timezone;
        await rt.persist();
        await window.museApi.applyAccountConfig(target.id);
        rt.toast(`Akun "${alias}" diperbarui.`);
      }
    } else {
      const item: AccountItem = {
        id: uid("acct"),
        alias,
        platform,
        url,
        role,
        proxy,
        timezone,
        notes: "",
        createdAt: now,
        lastUsedAt: now,
      };
      rt.state.accounts.push(item);
      rt.selectedAccountId = item.id;
      await rt.persist();
      rt.toast(`Akun "${alias}" ditambahkan. Klik untuk login 1x (tersimpan permanen).`);
    }

    rt.modal = null;
    rt.render();
  });
}
