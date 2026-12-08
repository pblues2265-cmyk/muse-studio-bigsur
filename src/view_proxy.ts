import type { AppRuntime } from "./app_context";
import { esc, roleLabel, TIMEZONE_PRESETS, uid } from "./presets";
import type { ProxyItem } from "./types";

let proxyLabelDraft = "";
let proxyUrlDraft = "";
let proxyTzDraft = "America/New_York";
let proxyBulkDraft = "";
let testingProxyId: string | null = null;

export function renderProxyTab(rt: AppRuntime): string {
  const proxies = rt.state.proxies || [];
  const accounts = rt.state.accounts;

  const proxyRowsHtml =
    proxies.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted);text-align:center;">Belum ada proxy tersimpan. Tambahkan di atas atau paste banyak proxy sekaligus.</td></tr>`
      : proxies
          .map(
            (p) => `
            <tr>
              <td><strong>${esc(p.label)}</strong><div class="subtext" style="margin:2px 0 0;">${esc(p.timezone)}</div></td>
              <td style="font-family:monospace;font-size:11.5px;word-break:break-all;">${esc(p.url)}</td>
              <td>
                ${
                  p.lastTestedIp
                    ? `<span class="chip green">${esc(p.lastTestedIp)} (${p.lastLatencyMs ?? 0}ms)</span>`
                    : `<span class="chip">Belum dites</span>`
                }
              </td>
              <td>
                <div class="row-flex">
                  <button class="btn btn-sm" data-px-test="${esc(p.id)}" ${testingProxyId === p.id ? "disabled" : ""} type="button">${testingProxyId === p.id ? "⏳..." : "⚡ Tes IP"}</button>
                  <button class="btn btn-sm btn-danger" data-px-del="${esc(p.id)}" type="button">Hapus</button>
                </div>
              </td>
            </tr>
          `
          )
          .join("");

  const accountAssignRows =
    accounts.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted);text-align:center;">Belum ada akun. Tambahkan akun di menu <strong>Akun &amp; Web</strong> terlebih dahulu.</td></tr>`
      : accounts
          .map((acc) => {
            const proxyOpts = [
              `<option value="" ${!acc.proxy ? "selected" : ""}>Langsung (Jaringan Mac / Tanpa Proxy)</option>`,
              ...proxies.map(
                (p) =>
                  `<option value="${esc(p.url)}" ${acc.proxy === p.url ? "selected" : ""}>${esc(p.label)} (${esc(p.url.slice(0, 32))})</option>`
              ),
              acc.proxy && !proxies.some((p) => p.url === acc.proxy)
                ? `<option value="${esc(acc.proxy)}" selected>Custom: ${esc(acc.proxy)}</option>`
                : "",
            ].join("");

            const tzOpts = TIMEZONE_PRESETS.map(
              (z) => `<option value="${esc(z.id)}" ${acc.timezone === z.id ? "selected" : ""}>${esc(z.label)}</option>`
            ).join("");

            return `
              <tr>
                <td>
                  <strong>${esc(acc.alias)}</strong>
                  <div class="subtext" style="margin:2px 0 0;">${esc(roleLabel(acc.role))}</div>
                </td>
                <td>
                  <select class="select" data-acct-px-sel="${esc(acc.id)}">${proxyOpts}</select>
                </td>
                <td>
                  <select class="select" data-acct-tz-sel="${esc(acc.id)}">${tzOpts}</select>
                </td>
                <td>
                  <button class="btn btn-sm btn-primary" data-acct-px-apply="${esc(acc.id)}" type="button">Terapkan</button>
                </td>
              </tr>
            `;
          })
          .join("");

  return `
    <div class="page-wrap">
      <div class="page-topbar">
        <div>
          <div class="pane-title">🛡 Proxy / VPN &amp; Zona Waktu (Timezone) per Akun</div>
          <div class="subtext" style="margin:0;">Kelola daftar proxy HTTP/SOCKS5, tes IP &amp; ping langsung, lalu pasang Proxy + Timezone (USA/Canada/Jepang/ID/SG) ke akun secara cepat.</div>
        </div>
        <div class="row-flex">
          <button class="btn btn-primary btn-sm" id="btn-px-distribute" type="button">🔀 Bagi Rata Proxy ke Semua Akun AI</button>
        </div>
      </div>
      <div class="page-body">
        <div class="grid-2" style="margin-bottom:14px;">
          <div class="card">
            <div class="card-title">Tambah 1 Proxy Baru</div>
            <div class="field-group">
              <label class="field-label">Label Proxy (contoh: USA Proxy 1, Jepang Residential)</label>
              <input id="px-label" class="input" value="${esc(proxyLabelDraft)}" placeholder="USA Proxy 1" />
            </div>
            <div class="field-group">
              <label class="field-label">URL Proxy (HTTP / HTTPS / SOCKS5)</label>
              <input id="px-url" class="input" value="${esc(proxyUrlDraft)}" placeholder="socks5://user:pass@ip:port atau http://ip:port" />
            </div>
            <div class="field-group">
              <label class="field-label">Timezone Pasangan Proxy Ini</label>
              <select id="px-tz" class="select">
                ${TIMEZONE_PRESETS.map(
                  (z) => `<option value="${esc(z.id)}" ${z.id === proxyTzDraft ? "selected" : ""}>${esc(z.label)}</option>`
                ).join("")}
              </select>
            </div>
            <button class="btn btn-primary" id="btn-px-add" type="button">+ Simpan ke Daftar Proxy</button>
          </div>

          <div class="card">
            <div class="card-title">Import Banyak Proxy Sekaligus (Bulk)</div>
            <p class="subtext">Tempel daftar proxy (1 baris = 1 proxy). Format mendukung <code>socks5://user:pass@host:port</code>, <code>http://host:port</code>, atau <code>host:port</code>.</p>
            <div class="field-group">
              <textarea id="px-bulk" class="textarea" rows="5" placeholder="socks5://user:pass@1.2.3.4:1080&#10;http://5.6.7.8:8080">${esc(proxyBulkDraft)}</textarea>
            </div>
            <button class="btn" id="btn-px-bulk-add" type="button">+ Import Semua Baris</button>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="card-title">Daftar Proxy Tersimpan (${proxies.length})</div>
          <table class="table">
            <thead>
              <tr><th>Label &amp; Timezone</th><th>URL Proxy</th><th>Status / IP</th><th>Aksi</th></tr>
            </thead>
            <tbody>${proxyRowsHtml}</tbody>
          </table>
        </div>

        <div class="card">
          <div class="card-title">Pasang Proxy &amp; Timezone Cepat ke Setiap Akun (${accounts.length} Akun)</div>
          <p class="subtext">Ubah Proxy atau Timezone akun di bawah lalu klik <strong>Terapkan</strong> — langsung aktif di sesi Chromium akun tersebut tanpa menghapus login!</p>
          <table class="table">
            <thead>
              <tr><th>Akun</th><th>Proxy / VPN</th><th>Timezone</th><th>Aksi</th></tr>
            </thead>
            <tbody>${accountAssignRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function bindProxyTabEvents(rt: AppRuntime): void {
  document.getElementById("px-label")?.addEventListener("input", (e) => {
    proxyLabelDraft = (e.target as HTMLInputElement).value;
  });
  document.getElementById("px-url")?.addEventListener("input", (e) => {
    proxyUrlDraft = (e.target as HTMLInputElement).value;
  });
  document.getElementById("px-tz")?.addEventListener("change", (e) => {
    proxyTzDraft = (e.target as HTMLSelectElement).value;
  });
  document.getElementById("px-bulk")?.addEventListener("input", (e) => {
    proxyBulkDraft = (e.target as HTMLTextAreaElement).value;
  });

  document.getElementById("btn-px-add")?.addEventListener("click", async () => {
    const url = proxyUrlDraft.trim();
    if (!url) {
      rt.toast("Isi URL proxy terlebih dahulu.");
      return;
    }
    const label = proxyLabelDraft.trim() || `Proxy ${(rt.state.proxies?.length || 0) + 1}`;
    const item: ProxyItem = {
      id: uid("px"),
      label,
      url,
      timezone: proxyTzDraft,
    };
    rt.state.proxies.push(item);
    proxyLabelDraft = "";
    proxyUrlDraft = "";
    await rt.persist();
    rt.toast(`Proxy "${label}" disimpan.`);
    rt.render();
  });

  document.getElementById("btn-px-bulk-add")?.addEventListener("click", async () => {
    const lines = proxyBulkDraft
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      rt.toast("Tempel minimal 1 baris proxy.");
      return;
    }
    lines.forEach((line, idx) => {
      rt.state.proxies.push({
        id: uid("px"),
        label: `Proxy #${rt.state.proxies.length + 1 + idx}`,
        url: line,
        timezone: proxyTzDraft,
      });
    });
    proxyBulkDraft = "";
    await rt.persist();
    rt.toast(`${lines.length} proxy berhasil di-import!`);
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-px-test]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const p = rt.state.proxies.find((x) => x.id === btn.dataset.pxTest);
      if (!p) return;
      testingProxyId = p.id;
      rt.render();
      const res = await window.museApi.testProxy(p.url);
      testingProxyId = null;
      if (res.ok) {
        p.lastTestedIp = res.ip;
        p.lastLatencyMs = res.latencyMs;
        await rt.persist();
        rt.toast(`Proxy "${p.label}" aktif! IP: ${res.ip} (${res.latencyMs}ms)`);
      } else {
        rt.toast(`Tes proxy "${p.label}" gagal: ${res.error}`);
      }
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-px-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      rt.state.proxies = rt.state.proxies.filter((x) => x.id !== btn.dataset.pxDel);
      await rt.persist();
      rt.render();
    });
  });

  document.getElementById("btn-px-distribute")?.addEventListener("click", async () => {
    if (rt.state.proxies.length === 0) {
      rt.toast("Tambahkan minimal 1 proxy ke daftar terlebih dahulu.");
      return;
    }
    const aiAccounts = rt.state.accounts.filter((a) => a.role !== "publisher");
    const targets = aiAccounts.length > 0 ? aiAccounts : rt.state.accounts;
    for (let i = 0; i < targets.length; i++) {
      const p = rt.state.proxies[i % rt.state.proxies.length];
      targets[i].proxy = p.url;
      targets[i].timezone = p.timezone || targets[i].timezone;
    }
    await rt.persist();
    for (const acc of targets) {
      await window.museApi.applyAccountConfig(acc.id);
    }
    rt.toast(`Proxy & Timezone dibagi rata ke ${targets.length} akun!`);
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-acct-px-apply]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.acctPxApply;
      if (!id) return;
      const acc = rt.state.accounts.find((a) => a.id === id);
      if (!acc) return;
      const pxSel = document.querySelector<HTMLSelectElement>(`[data-acct-px-sel="${id}"]`);
      const tzSel = document.querySelector<HTMLSelectElement>(`[data-acct-tz-sel="${id}"]`);
      acc.proxy = pxSel?.value || "";
      acc.timezone = tzSel?.value || "Asia/Jakarta";
      await rt.persist();
      await window.museApi.applyAccountConfig(acc.id);
      rt.toast(`Proxy & Timezone diterapkan untuk "${acc.alias}".`);
      rt.render();
    });
  });
}
