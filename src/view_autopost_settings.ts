import type { AppRuntime } from "./app_context";
import { esc, TIMEZONE_PRESETS, uid } from "./presets";
import { playTonePreset } from "./sound";

let postTitle = "";
let postCaption = "";
let postHashtags = "#fyp #rekomendasi #produkviral";
let postSchedule = "Hari ini · 19:30 WIB";
let postMediaPath = "";
let postSelectedAccounts = new Set<string>();

export function renderAutoPostTab(rt: AppRuntime): string {
  const pubAccounts = rt.state.accounts.filter((a) => a.role === "publisher");
  const allChannels = pubAccounts.length > 0 ? pubAccounts : rt.state.accounts;

  const channelCheckboxes =
    allChannels.length === 0
      ? `<div class="subtext">Belum ada akun kanal (YouTube, FB, IG, TikTok, Shopee). Tambahkan di tab <strong>Akun &amp; Web</strong> (bisa banyak akun per platform!).</div>`
      : allChannels
          .map(
            (a) => `
            <label class="attach-pill" style="cursor:pointer;">
              <input type="checkbox" data-ap-acct="${esc(a.id)}" ${postSelectedAccounts.has(a.id) ? "checked" : ""} />
              <span>${esc(a.alias)}</span>
            </label>
          `
          )
          .join("");

  const queueHtml =
    rt.state.autoPosts.length === 0
      ? `<div class="subtext">Belum ada antrean posting. Tambahkan manual di kiri atau klik <strong>ACC Final</strong> di Studio Produksi!</div>`
      : rt.state.autoPosts
          .map((item) => {
            const targetButtons = (item.targetAccountIds.length > 0
              ? item.targetAccountIds
              : pubAccounts.map((p) => p.id)
            )
              .map((aid) => rt.state.accounts.find((a) => a.id === aid))
              .filter((a): a is NonNullable<typeof a> => Boolean(a))
              .map(
                (acc) =>
                  `<button class="btn btn-sm btn-primary" data-ap-launch="${esc(item.id)}" data-ap-target="${esc(acc.id)}" type="button">📋 Salin &amp; Buka ${esc(acc.alias)}</button>`
              )
              .join("");

            return `
              <div class="card" style="padding:11px;margin-bottom:9px;">
                <div class="row-between">
                  <strong>${esc(item.title)}</strong>
                  <span class="chip ${item.status === "posted" ? "green" : "amber"}">${item.status === "posted" ? "Sudah Diposting ✓" : item.scheduleNote}</span>
                </div>
                <div class="subtext" style="margin:5px 0;white-space:pre-wrap;max-height:90px;overflow:hidden;">${esc(item.caption)}</div>
                ${item.hashtags ? `<div style="font-size:11.5px;color:#93c5fd;margin-bottom:6px;">${esc(item.hashtags)}</div>` : ""}
                ${item.mediaPath ? `<div style="font-size:11px;color:var(--text-muted);margin-bottom:6px;">🎬 Media: ${esc(item.mediaPath)}</div>` : ""}
                <div class="row-flex">
                  ${targetButtons || `<span class="subtext" style="margin:0;">Tambahkan akun YT/FB/IG/TikTok di tab Akun &amp; Web.</span>`}
                  <button class="btn btn-sm btn-green" data-ap-mark="${esc(item.id)}" type="button">${item.status === "posted" ? "↩ Antrekan Lagi" : "✓ Tandai Selesai"}</button>
                  <button class="btn btn-sm btn-danger" data-ap-del="${esc(item.id)}" type="button">Hapus</button>
                </div>
              </div>
            `;
          })
          .join("");

  return `
    <div class="page-wrap">
      <div class="page-topbar">
        <div>
          <div class="pane-title">Auto-Post Multi-Akun (YouTube / FB / IG / TikTok / Shopee)</div>
          <div class="subtext" style="margin:0;">Mendukung banyak akun per platform. 1 klik langsung menyalin Judul + Caption + Hashtag &amp; membuka sesi akun tujuan di Chromium!</div>
        </div>
      </div>
      <div class="page-body">
        <div class="grid-2">
          <div class="card">
            <div class="card-title">Tambah Antrean Posting Baru</div>
            <div class="field-group">
              <label class="field-label">Judul Konten / Video</label>
              <input id="ap-title" class="input" value="${esc(postTitle)}" placeholder="Judul video / postingan" />
            </div>
            <div class="field-group">
              <label class="field-label">Caption / Deskripsi</label>
              <textarea id="ap-caption" class="textarea" rows="4" placeholder="Tulis caption atau deskripsi...">${esc(postCaption)}</textarea>
            </div>
            <div class="row-flex">
              <div class="field-group" style="flex:1;">
                <label class="field-label">Hashtag</label>
                <input id="ap-hashtags" class="input" value="${esc(postHashtags)}" />
              </div>
              <div class="field-group" style="flex:1;">
                <label class="field-label">Jadwal / Catatan</label>
                <input id="ap-schedule" class="input" value="${esc(postSchedule)}" />
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">File Video / Gambar (opsional)</label>
              <div class="row-flex">
                <input id="ap-media" class="input" style="flex:1;" value="${esc(postMediaPath)}" placeholder="Pilih file dari MacBook..." />
                <button class="btn btn-sm" id="ap-pick-media" type="button">📁 Pilih File</button>
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">Pilih Akun Kanal Tujuan (bisa pilih banyak akun sekaligus)</label>
              <div class="attach-pills">${channelCheckboxes}</div>
            </div>
            <button class="btn btn-primary" id="ap-add-btn" type="button">+ Masuk Antrean Posting</button>
          </div>

          <div class="card">
            <div class="card-title">Antrean Siap Posting (${rt.state.autoPosts.length})</div>
            ${queueHtml}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindAutoPostTabEvents(rt: AppRuntime): void {
  document.getElementById("ap-title")?.addEventListener("input", (e) => {
    postTitle = (e.target as HTMLInputElement).value;
  });
  document.getElementById("ap-caption")?.addEventListener("input", (e) => {
    postCaption = (e.target as HTMLTextAreaElement).value;
  });
  document.getElementById("ap-hashtags")?.addEventListener("input", (e) => {
    postHashtags = (e.target as HTMLInputElement).value;
  });
  document.getElementById("ap-schedule")?.addEventListener("input", (e) => {
    postSchedule = (e.target as HTMLInputElement).value;
  });
  document.getElementById("ap-media")?.addEventListener("input", (e) => {
    postMediaPath = (e.target as HTMLInputElement).value;
  });

  document.getElementById("ap-pick-media")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Video / Foto untuk Diposting", multiple: false });
    if (picked[0]?.localPath) {
      postMediaPath = picked[0].localPath;
      rt.render();
    }
  });

  document.querySelectorAll<HTMLInputElement>("[data-ap-acct]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const id = cb.dataset.apAcct!;
      if (cb.checked) postSelectedAccounts.add(id);
      else postSelectedAccounts.delete(id);
    });
  });

  document.getElementById("ap-add-btn")?.addEventListener("click", async () => {
    if (!postTitle.trim() && !postCaption.trim()) {
      rt.toast("Isi judul atau caption terlebih dahulu.");
      return;
    }
    rt.state.autoPosts.unshift({
      id: uid("post"),
      title: postTitle.trim() || "Postingan Baru",
      caption: postCaption.trim(),
      hashtags: postHashtags.trim(),
      scheduleNote: postSchedule.trim() || "Siap Posting",
      mediaPath: postMediaPath.trim(),
      targetAccountIds: Array.from(postSelectedAccounts),
      status: "queued",
      createdAt: Date.now(),
    });
    postTitle = "";
    postCaption = "";
    postMediaPath = "";
    await rt.persist();
    rt.toast("Ditambahkan ke antrean Auto-Post!");
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-ap-launch]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const post = rt.state.autoPosts.find((p) => p.id === btn.dataset.apLaunch);
      const targetId = btn.dataset.apTarget;
      if (!post || !targetId) return;
      const fullText = [post.title, "", post.caption, "", post.hashtags].filter(Boolean).join("\n");
      await window.museApi.copyClipboard(fullText);
      rt.toast("Judul + Caption + Hashtag disalin! Membuka akun tujuan...");
      rt.openAccountWeb(targetId);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-ap-mark]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const post = rt.state.autoPosts.find((p) => p.id === btn.dataset.apMark);
      if (!post) return;
      post.status = post.status === "posted" ? "queued" : "posted";
      await rt.persist();
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-ap-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      rt.state.autoPosts = rt.state.autoPosts.filter((p) => p.id !== btn.dataset.apDel);
      await rt.persist();
      rt.render();
    });
  });
}

export function renderSettingsTab(rt: AppRuntime): string {
  const s = rt.state.settings;
  const activeCount = rt.webStatus.activeViewIds.length;
  return `
    <div class="page-wrap">
      <div class="page-topbar">
        <div>
          <div class="pane-title">🔔 Suara Notifikasi, Hemat RAM &amp; Pengaturan (Big Sur)</div>
          <div class="subtext" style="margin:0;">Atur bunyi notifikasi saat agen selesai menjawab, serta optimasi RAM MacBook Pro 2013.</div>
        </div>
      </div>
      <div class="page-body">
        <div class="grid-2">
          <div class="card">
            <div class="card-title">🔔 Suara Notifikasi Balasan Agen</div>
            <p class="subtext">Otomatis berbunyi &amp; muncul notif macOS saat agen selesai menjawab di <strong>Grup Tim</strong> atau <strong>Studio Produksi</strong>.</p>
            <div class="field-group">
              <label class="row-flex" style="cursor:pointer;">
                <input type="checkbox" id="set-sound-enabled" ${s.soundEnabled !== false ? "checked" : ""} />
                <strong>Aktifkan Suara Notifikasi</strong>
              </label>
            </div>
            <div class="field-group">
              <label class="row-flex" style="cursor:pointer;">
                <input type="checkbox" id="set-desktop-notify" ${s.desktopNotifyEnabled !== false ? "checked" : ""} />
                <span>Tampilkan Banner Notifikasi Desktop macOS</span>
              </label>
            </div>
            <div class="field-group">
              <label class="field-label">Pilihan Nada Notifikasi</label>
              <select id="set-sound-preset" class="select">
                <option value="glass" ${s.soundPreset === "glass" ? "selected" : ""}>Glass (Klasik macOS)</option>
                <option value="ping" ${s.soundPreset === "ping" ? "selected" : ""}>Ping (Cepat &amp; Tajam)</option>
                <option value="chime" ${s.soundPreset === "chime" ? "selected" : ""}>Chime (3 Nada Lembut)</option>
                <option value="pop" ${s.soundPreset === "pop" ? "selected" : ""}>Pop (Ringkas)</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">Volume Suara: <strong id="set-vol-label">${s.soundVolume ?? 85}%</strong></label>
              <input id="set-sound-volume" type="range" min="10" max="100" value="${s.soundVolume ?? 85}" style="width:100%;" />
            </div>
            <div class="row-flex" style="margin-top:8px;">
              <button class="btn btn-primary" id="btn-test-sound" type="button">🔊 Tes Suara Sekarang</button>
              <button class="btn" id="btn-save-sound" type="button">💾 Simpan Pengaturan Notif</button>
            </div>
          </div>

          <div class="card">
            <div class="card-title">❄ Hemat RAM &amp; Performa MacBook Pro 2013</div>
            <p class="subtext">Saat ini ada <strong>${activeCount}</strong> tab Chromium aktif di RAM. Tab yang di-hibernasi tetap menyimpan sesi login permanen di disk (tidak akan logout).</p>
            <div class="field-group">
              <label class="field-label">Maksimal Tab Chromium Aktif Bersamaan (Rekomendasi Big Sur: 2)</label>
              <select id="set-max-views" class="select">
                <option value="1" ${s.maxActiveWebViews === 1 ? "selected" : ""}>1 Tab (Super Hemat RAM 4GB/8GB)</option>
                <option value="2" ${s.maxActiveWebViews === 2 ? "selected" : ""}>2 Tab (Seimbang — Rekomendasi Big Sur)</option>
                <option value="3" ${s.maxActiveWebViews === 3 ? "selected" : ""}>3 Tab (Cepat)</option>
                <option value="4" ${s.maxActiveWebViews === 4 ? "selected" : ""}>4 Tab (RAM 16GB)</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">Batas Waktu Tunggu Jawaban Agen (detik)</label>
              <input id="set-timeout" class="input" type="number" min="20" max="240" value="${s.responseTimeoutSec}" />
            </div>
            <div class="field-group">
              <label class="field-label">Zona Waktu Default untuk Akun Baru</label>
              <select id="set-tz" class="select">
                ${TIMEZONE_PRESETS.map(
                  (z) => `<option value="${esc(z.id)}" ${z.id === s.defaultTimezone ? "selected" : ""}>${esc(z.label)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="row-flex" style="margin-top:10px;">
              <button class="btn btn-primary" id="btn-save-settings" type="button">💾 Simpan Pengaturan</button>
              <button class="btn" id="btn-hibernate-all" type="button">❄ Hibernasi Semua Tab</button>
              <button class="btn" id="btn-export-backup" type="button">⬇ Backup JSON</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindSettingsTabEvents(rt: AppRuntime): void {
  const volInput = document.getElementById("set-sound-volume") as HTMLInputElement | null;
  const volLabel = document.getElementById("set-vol-label");
  volInput?.addEventListener("input", () => {
    if (volLabel && volInput) volLabel.textContent = `${volInput.value}%`;
  });

  document.getElementById("btn-test-sound")?.addEventListener("click", () => {
    const preset = ((document.getElementById("set-sound-preset") as HTMLSelectElement)?.value ||
      "glass") as "glass" | "ping" | "chime" | "pop";
    const vol = Number((document.getElementById("set-sound-volume") as HTMLInputElement)?.value || 85);
    playTonePreset(preset, vol);
    rt.toast(`Memutar nada "${preset}" (${vol}%)`);
  });

  const saveAllSettings = async () => {
    rt.state.settings.soundEnabled = Boolean(
      (document.getElementById("set-sound-enabled") as HTMLInputElement)?.checked
    );
    rt.state.settings.desktopNotifyEnabled = Boolean(
      (document.getElementById("set-desktop-notify") as HTMLInputElement)?.checked
    );
    rt.state.settings.soundPreset = ((document.getElementById("set-sound-preset") as HTMLSelectElement)?.value ||
      "glass") as "glass" | "ping" | "chime" | "pop";
    rt.state.settings.soundVolume = Number(
      (document.getElementById("set-sound-volume") as HTMLInputElement)?.value || 85
    );
    rt.state.settings.maxActiveWebViews = Number(
      (document.getElementById("set-max-views") as HTMLSelectElement)?.value || 2
    );
    rt.state.settings.responseTimeoutSec = Number(
      (document.getElementById("set-timeout") as HTMLInputElement)?.value || 90
    );
    rt.state.settings.defaultTimezone =
      (document.getElementById("set-tz") as HTMLSelectElement)?.value || "Asia/Jakarta";
    await rt.persist();
    rt.toast("Pengaturan notifikasi & hemat RAM disimpan!");
    rt.render();
  };

  document.getElementById("btn-save-sound")?.addEventListener("click", saveAllSettings);
  document.getElementById("btn-save-settings")?.addEventListener("click", saveAllSettings);

  document.getElementById("btn-hibernate-all")?.addEventListener("click", async () => {
    const res = await window.museApi.hibernateOthers(undefined);
    rt.toast(`Berhasil hibernasi ${res.closed} tab Chromium. RAM dibebaskan, semua sesi login tetap aman!`);
    rt.render();
  });

  document.getElementById("btn-export-backup")?.addEventListener("click", async () => {
    const res = await window.museApi.saveTextFile(
      "muse_studio_backup.json",
      JSON.stringify(rt.state, null, 2)
    );
    if (res.ok) rt.toast(`Backup disimpan ke ${res.filePath}`);
  });
}
