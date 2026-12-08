import { createStudioJobFromSteps, pickPoolAccounts, type AppRuntime } from "./app_context";
import { esc, poolLabel, uid } from "./presets";
import type { BusinessFlow, CustomFlowStep, MediaAttachment } from "./types";

// Draft states for Hub forms
let affProduct = "";
let affPlatform = "Shopee Video + TikTok Affiliate";
let affHook = "Masalah Harian -> Solusi Cepat -> CTA Keranjang Kuning";
let affVariations = 3;
let affNotes = "";
let affRefFiles: MediaAttachment[] = [];

let shopeeNote = "";
let shopeeScreenshots: MediaAttachment[] = [];

let listCategory: "digital" | "music" | "shopee" = "digital";
let listMarket = "Lynk.id + Gumroad (Gratis)";
let listPrice = "49000";
let listAssetLink = "";
let listBatchLines = "";

// Flow builder modal drafts
let flowBuilderName = "";
let flowBuilderInput = "Topik / Produk / Link";
let flowBuilderTarget = "Auto-Post & Marketplace Gratis";
let flowBuilderSteps: CustomFlowStep[] = [];

// Run flow modal drafts
let runFlowBrief = "";
let runFlowFiles: MediaAttachment[] = [];

export function renderHubTab(rt: AppRuntime): string {
  const sub = rt.hubSubTab;

  let bodyHtml = "";

  if (sub === "flows") {
    const cardsHtml = rt.state.flows
      .map((f) => {
        const stepsPreview = f.steps
          .map((s, idx) => `<div style="font-size:11.5px;color:var(--text-muted);margin-top:3px;">${idx + 1}. <strong>${esc(s.title)}</strong> <span class="chip">${esc(s.pool)}</span></div>`)
          .join("");
        return `
          <div class="card">
            <div class="card-title">
              <span>${esc(f.name)}</span>
              <span class="chip blue">${f.steps.length} tahap</span>
            </div>
            <div class="subtext">Target: ${esc(f.targetNote)}</div>
            <div style="margin-bottom:10px;">${stepsPreview}</div>
            <div class="row-flex">
              <button class="btn btn-primary btn-sm" data-flow-run="${esc(f.id)}" type="button">▶ Jalankan di Studio (Preview/ACC)</button>
              <button class="btn btn-sm" data-flow-edit="${esc(f.id)}" type="button">Edit Alur</button>
              <button class="btn btn-sm btn-danger" data-flow-del="${esc(f.id)}" type="button">Hapus</button>
            </div>
          </div>
        `;
      })
      .join("");

    bodyHtml = `
      <div class="row-between" style="margin-bottom:12px;">
        <div>
          <h3 style="margin:0;">Alur Bisnis Manual (Bebas Tambah &amp; Edit Tahapan)</h3>
          <div class="subtext" style="margin:2px 0 0;">Setiap alur berjalan bertahap di <strong>Studio Produksi</strong> agar Anda bisa preview hasil, kirim foto referensi/revisi, lalu ACC ke tahap berikutnya.</div>
        </div>
        <button class="btn btn-primary" id="btn-hub-new-flow" type="button">+ Buat Alur Bisnis Baru</button>
      </div>
      <div class="grid-2">${cardsHtml}</div>
    `;
  } else if (sub === "affiliate") {
    const refHtml =
      affRefFiles.length > 0
        ? `<div class="attach-pills">${affRefFiles
            .map((f, i) => `<span class="attach-pill">🖼 ${esc(f.name)} <button data-rm-aff-ref="${i}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`)
            .join("")}</div>`
        : `<div class="subtext" style="margin:4px 0 0;">Lampirkan foto produk/referensi agar script &amp; video Muse mengikuti produk asli Anda.</div>`;

    const histHtml =
      rt.state.affiliates.length === 0
        ? `<div class="subtext">Belum ada kampanye affiliate. Buat di sebelah kiri!</div>`
        : rt.state.affiliates
            .map(
              (c) => `
              <div class="card" style="padding:10px;margin-bottom:8px;">
                <div class="row-between">
                  <strong>${esc(c.product)}</strong>
                  <span class="chip blue">${c.variations} variasi video</span>
                </div>
                <div class="subtext" style="margin:3px 0 6px;">${esc(c.platform)} · ${esc(c.hookStyle)}</div>
                <div class="row-flex">
                  ${c.studioJobId ? `<button class="btn btn-sm btn-primary" data-open-job="${esc(c.studioJobId)}" type="button">🎬 Buka di Studio (Preview/Revisi/ACC)</button>` : ""}
                  <button class="btn btn-sm" data-aff-ffmpeg="${esc(c.id)}" type="button">⬇ Script FFmpeg Gratis (.sh)</button>
                </div>
              </div>
            `
            )
            .join("");

    bodyHtml = `
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Proyek Video Affiliate (Shopee / TikTok)</div>
          <p class="subtext">Otomatis buat tahap Script + N variasi Video across akun Muse Video Anda. Semua masuk ke Studio agar Anda bisa preview video, revisi dengan foto referensi, lalu ACC!</p>
          <div class="field-group">
            <label class="field-label">Nama Produk / Link Produk Affiliate</label>
            <input id="aff-product" class="input" value="${esc(affProduct)}" placeholder="Contoh: Tumbler Stainless Tahan Dingin 12 Jam" />
          </div>
          <div class="field-group">
            <label class="field-label">Target Platform</label>
            <input id="aff-platform" class="input" value="${esc(affPlatform)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Gaya Hook Video</label>
            <input id="aff-hook" class="input" value="${esc(affHook)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Jumlah Variasi Video (dibagi ke akun Muse Video Anda)</label>
            <input id="aff-variations" class="input" type="number" min="1" max="10" value="${affVariations}" />
          </div>
          <div class="field-group">
            <label class="field-label">Catatan Harga / Promo / CTA</label>
            <textarea id="aff-notes" class="textarea" rows="2" placeholder="Contoh: Diskon 50% hari ini, klik keranjang kuning kiri bawah">${esc(affNotes)}</textarea>
          </div>
          <div class="field-group">
            <label class="field-label">Foto Produk / Referensi Visual</label>
            <button class="btn btn-sm" id="btn-aff-pick-ref" type="button">+ Lampirkan Foto Produk</button>
            ${refHtml}
          </div>
          <div class="row-flex" style="margin-top:10px;">
            <button class="btn btn-primary" id="btn-aff-launch" type="button">🎬 Buat &amp; Preview di Studio Produksi</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">Riwayat Kampanye Affiliate (${rt.state.affiliates.length})</div>
          ${histHtml}
        </div>
      </div>
    `;
  } else {
    // Multi-Muse Listing + Shopee Competitor Screenshot Optimization
    const ssHtml =
      shopeeScreenshots.length > 0
        ? `<div class="attach-pills">${shopeeScreenshots
            .map((f, i) => `<span class="attach-pill">📸 ${esc(f.name)} <button data-rm-ss="${i}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`)
            .join("")}</div>`
        : `<div class="subtext" style="margin:4px 0 0;">Upload screenshot etalase produk kompetitor di Shopee.</div>`;

    const listRowsHtml =
      rt.state.listings.length === 0
        ? `<tr><td colspan="5" style="color:var(--text-muted);text-align:center;">Belum ada antrean listing.</td></tr>`
        : rt.state.listings
            .map((it) => {
              const acc = rt.state.accounts.find((a) => a.id === it.assignedAccountId);
              return `
                <tr>
                  <td><span class="chip blue">${esc(it.category)}</span></td>
                  <td><strong>${esc(it.title)}</strong><div class="subtext" style="margin:2px 0 0;">${esc(it.marketplace)} · Rp ${esc(it.price)}</div></td>
                  <td>${acc ? esc(acc.alias) : "Auto Muse"}</td>
                  <td><span class="chip ${it.status === "ready" || it.status === "published" ? "green" : "amber"}">${esc(it.status)}</span></td>
                  <td>
                    <div class="row-flex">
                      <button class="btn btn-sm btn-primary" data-list-studio="${esc(it.id)}" type="button">Studio</button>
                      <button class="btn btn-sm btn-danger" data-list-del="${esc(it.id)}" type="button">✕</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join("");

    bodyHtml = `
      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card">
          <div class="card-title">Optimasi Produk Baru Shopee (Screenshot Kompetitor)</div>
          <p class="subtext">Lampirkan screenshot etalase kompetitor -> Google AI Pro analisa &amp; buat konsep desain + mockup -> Muse Teks buat judul SEO &amp; deskripsi -> Muse Video buat video etalase. Semua bisa Anda preview &amp; revisi per tahap di Studio!</p>
          <div class="field-group">
            <label class="field-label">Screenshot Etalase Kompetitor</label>
            <button class="btn btn-sm" id="btn-shopee-pick-ss" type="button">📸 Pilih Screenshot Kompetitor</button>
            ${ssHtml}
          </div>
          <div class="field-group">
            <label class="field-label">Catatan Keunggulan Produk Anda / Target Harga</label>
            <textarea id="shopee-note" class="textarea" rows="3" placeholder="Contoh: Produk saya bahan lebih tebal, target harga Rp 79.000, ingin desain lebih premium...">${esc(shopeeNote)}</textarea>
          </div>
          <button class="btn btn-primary" id="btn-shopee-launch" type="button">🚀 Proses di Studio (Preview/Revisi/ACC)</button>
        </div>

        <div class="card">
          <div class="card-title">Multi-Muse Batch Listing (Produk Digital / Lagu / Shopee)</div>
          <p class="subtext">Masukkan banyak judul sekaligus (1 baris = 1 produk/lagu), otomatis dibagi ke beberapa akun Muse Anda untuk dibuatkan deskripsi SEO &amp; siap export CSV gratis.</p>
          <div class="row-flex">
            <div class="field-group" style="flex:1;">
              <label class="field-label">Kategori</label>
              <select id="list-category" class="select">
                <option value="digital" ${listCategory === "digital" ? "selected" : ""}>Produk Digital (Ebook/Template/Preset)</option>
                <option value="music" ${listCategory === "music" ? "selected" : ""}>Lagu / Beat / BGM</option>
                <option value="shopee" ${listCategory === "shopee" ? "selected" : ""}>Produk Shopee</option>
              </select>
            </div>
            <div class="field-group" style="flex:1;">
              <label class="field-label">Harga (Rp)</label>
              <input id="list-price" class="input" value="${esc(listPrice)}" />
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Target Marketplace Gratis</label>
            <input id="list-market" class="input" value="${esc(listMarket)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Link File Asset (Google Drive / Dropbox, opsional)</label>
            <input id="list-asset" class="input" value="${esc(listAssetLink)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="field-group">
            <label class="field-label">Daftar Judul Produk / Lagu (1 baris = 1 item)</label>
            <textarea id="list-batch-lines" class="textarea" rows="3" placeholder="Template Notion Keuangan UMKM&#10;Beat Lo-Fi Chill untuk YouTube Vlog&#10;Preset Lightroom Estetik">${esc(listBatchLines)}</textarea>
          </div>
          <div class="row-flex">
            <button class="btn btn-primary" id="btn-list-add-batch" type="button">+ Tambahkan &amp; Bagi ke Multi-Muse</button>
            <button class="btn" id="btn-list-export-csv" type="button">⬇ Export CSV Gratis</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Daftar Antrean Multi-Muse Listing (${rt.state.listings.length})</div>
        <table class="table">
          <thead>
            <tr><th>Kategori</th><th>Judul &amp; Toko</th><th>Agen Muse</th><th>Status</th><th>Aksi</th></tr>
          </thead>
          <tbody>${listRowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="page-wrap">
      <div class="page-topbar">
        <div>
          <div class="pane-title">Hub Bisnis Gratis (100% Tanpa API Berbayar)</div>
          <div class="subtext" style="margin:0;">Semua alur terhubung langsung ke <strong>Studio Produksi</strong> agar Anda bisa preview, revisi dengan foto referensi, lalu ACC.</div>
        </div>
        <div class="tabs-row">
          <button class="tab-chip ${sub === "flows" ? "active" : ""}" data-hub-sub="flows" type="button">1. Alur Bisnis (Manual)</button>
          <button class="tab-chip ${sub === "affiliate" ? "active" : ""}" data-hub-sub="affiliate" type="button">2. Affiliate Video</button>
          <button class="tab-chip ${sub === "listing" ? "active" : ""}" data-hub-sub="listing" type="button">3. Multi-Muse Listing &amp; Shopee</button>
        </div>
      </div>
      <div class="page-body">${bodyHtml}</div>
    </div>
  `;
}

export function bindHubTabEvents(rt: AppRuntime): void {
  document.querySelectorAll<HTMLButtonElement>("[data-hub-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rt.hubSubTab = (btn.dataset.hubSub as AppRuntime["hubSubTab"]) || "flows";
      rt.render();
    });
  });

  // Flows events
  document.getElementById("btn-hub-new-flow")?.addEventListener("click", () => {
    flowBuilderName = "";
    flowBuilderInput = "Topik / Produk / Link";
    flowBuilderTarget = "Auto-Post & Marketplace Gratis";
    flowBuilderSteps = [
      { title: "Riset & Konsep", pool: "google_pro", instruction: "Riset ide dan buat konsep utama yang menarik." },
      { title: "Tulis Naskah / Copywriting", pool: "muse_text", instruction: "Buat naskah lengkap & judul SEO siap pakai." },
      { title: "Generate Video", pool: "muse_video", instruction: "Buat video visual menarik sesuai naskah." },
    ];
    rt.modal = { kind: "flow" };
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-flow-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = rt.state.flows.find((x) => x.id === btn.dataset.flowEdit);
      if (!f) return;
      flowBuilderName = f.name;
      flowBuilderInput = f.inputLabel;
      flowBuilderTarget = f.targetNote;
      flowBuilderSteps = f.steps.map((s) => ({ ...s }));
      rt.modal = { kind: "flow", editId: f.id };
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-flow-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.flowDel;
      if (!id || !confirm("Hapus alur bisnis ini?")) return;
      rt.state.flows = rt.state.flows.filter((f) => f.id !== id);
      await rt.persist();
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-flow-run]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.flowRun;
      if (!id) return;
      runFlowBrief = "";
      runFlowFiles = [];
      rt.modal = { kind: "run-flow", flowId: id };
      rt.render();
    });
  });

  // Affiliate events
  document.getElementById("aff-product")?.addEventListener("input", (e) => {
    affProduct = (e.target as HTMLInputElement).value;
  });
  document.getElementById("aff-platform")?.addEventListener("input", (e) => {
    affPlatform = (e.target as HTMLInputElement).value;
  });
  document.getElementById("aff-hook")?.addEventListener("input", (e) => {
    affHook = (e.target as HTMLInputElement).value;
  });
  document.getElementById("aff-variations")?.addEventListener("input", (e) => {
    affVariations = Math.max(1, Math.min(10, Number((e.target as HTMLInputElement).value || 1)));
  });
  document.getElementById("aff-notes")?.addEventListener("input", (e) => {
    affNotes = (e.target as HTMLTextAreaElement).value;
  });

  document.getElementById("btn-aff-pick-ref")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Foto Produk Affiliate" });
    if (picked.length > 0) {
      affRefFiles.push(...picked);
      rt.render();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-aff-ref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      affRefFiles.splice(Number(btn.dataset.rmAffRef), 1);
      rt.render();
    });
  });

  document.getElementById("btn-aff-launch")?.addEventListener("click", async () => {
    if (!affProduct.trim()) {
      rt.toast("Isi nama/link produk affiliate terlebih dahulu.");
      return;
    }
    const museVidPool = pickPoolAccounts(rt.state.accounts, "muse_video");
    const steps: Array<{ title: string; pool: "google_pro" | "muse_text" | "muse_video"; instruction: string; accountId?: string | null }> = [
      {
        title: `Script ${affVariations} Angle Affiliate`,
        pool: "muse_text",
        instruction: `Buatkan ${affVariations} variasi script video affiliate pendek 15-30 detik untuk produk "${affProduct}" di ${affPlatform}. Gaya hook: ${affHook}. Catatan promo: ${affNotes || "-"}. Sertakan caption & hashtag jualan.`,
      },
    ];
    for (let i = 0; i < affVariations; i++) {
      const acc = museVidPool.length > 0 ? museVidPool[i % museVidPool.length] : null;
      steps.push({
        title: `Render Video Affiliate #${i + 1}`,
        pool: "muse_video",
        accountId: acc?.id || null,
        instruction: `Generate video affiliate variasi #${i + 1} (rasio 9:16 vertikal, tajam & menarik perhatian) berdasarkan script variasi #${i + 1} di tahap sebelumnya dan foto produk referensi.`,
      });
    }

    const job = createStudioJobFromSteps(rt.state, {
      title: `Affiliate: ${affProduct.trim()}`,
      sourceType: "affiliate",
      brief: `Produk: ${affProduct}\nPlatform: ${affPlatform}\nHook: ${affHook}\nPromo: ${affNotes}`,
      initialFiles: [...affRefFiles],
      steps,
    });
    // Also attach product photos to each video step so Muse Video can use them!
    for (let i = 1; i < job.steps.length; i++) {
      job.steps[i].referenceFiles = [...affRefFiles];
    }

    rt.state.studioJobs.unshift(job);
    rt.state.affiliates.unshift({
      id: uid("aff"),
      product: affProduct.trim(),
      platform: affPlatform,
      hookStyle: affHook,
      variations: affVariations,
      notes: affNotes,
      referenceFiles: [...affRefFiles],
      studioJobId: job.id,
      createdAt: Date.now(),
    });
    affProduct = "";
    affNotes = "";
    affRefFiles = [];
    await rt.persist();
    rt.toast("Proyek Affiliate dibuat! Silakan jalankan, preview, revisi & ACC per tahap di Studio.");
    rt.openStudioJob(job.id);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-open-job]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.openJob) rt.openStudioJob(btn.dataset.openJob);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-aff-ffmpeg]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const c = rt.state.affiliates.find((x) => x.id === btn.dataset.affFfmpeg);
      if (!c) return;
      const safe = c.product.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
      const script = [
        "#!/bin/bash",
        `# Script FFmpeg Gratis MacBook Big Sur untuk Affiliate: ${c.product}`,
        "# Pastikan sudah install ffmpeg (brew install ffmpeg)",
        'INPUT_DIR="$HOME/Downloads/MuseStudio"',
        'OUT_DIR="$HOME/Downloads/MuseStudio/Final_Affiliate"',
        'mkdir -p "$OUT_DIR"',
        'for f in "$INPUT_DIR"/*.mp4; do',
        '  [ -e "$f" ] || continue',
        '  base=$(basename "$f" .mp4)',
        '  ffmpeg -y -i "$f" -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1" -c:v libx264 -preset fast -crf 22 -c:a aac "$OUT_DIR/${base}_9x16.mp4"',
        "done",
        'echo "Selesai! Video 9:16 siap upload ada di $OUT_DIR"',
      ].join("\n");
      const res = await window.museApi.saveTextFile(`affiliate_${safe}_ffmpeg.sh`, script);
      if (res.ok) rt.toast(`Script FFmpeg disimpan ke ${res.filePath}`);
    });
  });

  // Listing & Shopee events
  document.getElementById("shopee-note")?.addEventListener("input", (e) => {
    shopeeNote = (e.target as HTMLTextAreaElement).value;
  });
  document.getElementById("btn-shopee-pick-ss")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Screenshot Etalase Kompetitor Shopee" });
    if (picked.length > 0) {
      shopeeScreenshots.push(...picked);
      rt.render();
    }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-rm-ss]").forEach((btn) => {
    btn.addEventListener("click", () => {
      shopeeScreenshots.splice(Number(btn.dataset.rmSs), 1);
      rt.render();
    });
  });

  document.getElementById("btn-shopee-launch")?.addEventListener("click", async () => {
    if (shopeeScreenshots.length === 0 && !shopeeNote.trim()) {
      rt.toast("Lampirkan screenshot etalase kompetitor atau isi catatan produk terlebih dahulu.");
      return;
    }
    const job = createStudioJobFromSteps(rt.state, {
      title: `Optimasi Shopee: ${shopeeNote.slice(0, 36) || "Produk Baru"}`,
      sourceType: "shopee_opt",
      brief: shopeeNote.trim() || "Analisa screenshot etalase kompetitor terlampir untuk optimasi produk baru Shopee.",
      initialFiles: [...shopeeScreenshots],
      steps: [
        {
          title: "Analisa Screenshot, Desain & Mockup Produk Baru",
          pool: "google_pro",
          instruction:
            "Bedah screenshot etalase kompetitor terlampir. Berikan konsep desain produk baru yang lebih menarik, panduan warna/layout foto utama, dan prompt mockup siap pakai.",
        },
        {
          title: "Judul SEO, Deskripsi Persuasif & Variasi Shopee",
          pool: "muse_text",
          instruction:
            "Buatkan 3 pilihan Judul SEO Shopee (maks 100 karakter), deskripsi produk lengkap (manfaat, spesifikasi, cara pakai, garansi), serta kata kunci pencarian.",
        },
        {
          title: "Video Showcase Etalase Shopee",
          pool: "muse_video",
          instruction:
            "Buat video showcase produk 10-15 detik yang menarik untuk etalase Shopee & Shopee Video.",
        },
      ],
    });
    rt.state.studioJobs.unshift(job);
    shopeeNote = "";
    shopeeScreenshots = [];
    await rt.persist();
    rt.toast("Proyek Optimasi Shopee masuk ke Studio Produksi!");
    rt.openStudioJob(job.id);
  });

  document.getElementById("list-category")?.addEventListener("change", (e) => {
    listCategory = (e.target as HTMLSelectElement).value as "digital" | "music" | "shopee";
    if (listCategory === "music") listMarket = "BeatStars + SoundOn + Lynk.id";
    else if (listCategory === "shopee") listMarket = "Shopee Seller Center";
    else listMarket = "Lynk.id + Gumroad (Gratis)";
    rt.render();
  });
  document.getElementById("list-price")?.addEventListener("input", (e) => {
    listPrice = (e.target as HTMLInputElement).value;
  });
  document.getElementById("list-market")?.addEventListener("input", (e) => {
    listMarket = (e.target as HTMLInputElement).value;
  });
  document.getElementById("list-asset")?.addEventListener("input", (e) => {
    listAssetLink = (e.target as HTMLInputElement).value;
  });
  document.getElementById("list-batch-lines")?.addEventListener("input", (e) => {
    listBatchLines = (e.target as HTMLTextAreaElement).value;
  });

  document.getElementById("btn-list-add-batch")?.addEventListener("click", async () => {
    const lines = listBatchLines
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      rt.toast("Masukkan minimal 1 judul produk/lagu (1 baris = 1 item).");
      return;
    }
    const musePool = pickPoolAccounts(rt.state.accounts, "muse_text");
    lines.forEach((title, idx) => {
      const assigned = musePool.length > 0 ? musePool[idx % musePool.length].id : null;
      rt.state.listings.unshift({
        id: uid("list"),
        category: listCategory,
        title,
        marketplace: listMarket,
        price: listPrice,
        assetLink: listAssetLink,
        seoDesc: "",
        assignedAccountId: assigned,
        status: "draft",
      });
    });
    listBatchLines = "";
    await rt.persist();
    rt.toast(`${lines.length} item ditambahkan & dibagi ke akun Muse Anda!`);
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-list-studio]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = rt.state.listings.find((l) => l.id === btn.dataset.listStudio);
      if (!item) return;
      const job = createStudioJobFromSteps(rt.state, {
        title: `Listing (${item.category}): ${item.title}`,
        sourceType: "listing",
        brief: `Kategori: ${item.category}\nJudul: ${item.title}\nMarketplace: ${item.marketplace}\nHarga: Rp ${item.price}\nAsset: ${item.assetLink || "-"}`,
        steps: [
          {
            title: "Buat Judul SEO, Deskripsi & Tag Listing",
            pool: "muse_text",
            accountId: item.assignedAccountId,
            instruction: `Buatkan judul komersial SEO, deskripsi jualan lengkap, bullet keunggulan, tag pencarian, dan CTA untuk produk "${item.title}" di ${item.marketplace} (harga Rp ${item.price}).`,
          },
          {
            title: "Konsep Cover / Thumbnail Promosi",
            pool: "google_pro",
            instruction: `Buat konsep desain cover/thumbnail & prompt mockup yang menarik pembeli untuk "${item.title}".`,
          },
        ],
      });
      item.status = "review";
      rt.state.studioJobs.unshift(job);
      await rt.persist();
      rt.openStudioJob(job.id);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-list-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      rt.state.listings = rt.state.listings.filter((l) => l.id !== btn.dataset.listDel);
      await rt.persist();
      rt.render();
    });
  });

  document.getElementById("btn-list-export-csv")?.addEventListener("click", async () => {
    if (rt.state.listings.length === 0) {
      rt.toast("Belum ada data listing untuk di-export.");
      return;
    }
    const header = "Kategori,Judul,Marketplace,Harga,LinkAsset,Status,DeskripsiSEO";
    const rows = rt.state.listings.map((l) =>
      [l.category, l.title, l.marketplace, l.price, l.assetLink, l.status, l.seoDesc]
        .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const res = await window.museApi.saveTextFile("muse_studio_listings.csv", [header, ...rows].join("\n"));
    if (res.ok) rt.toast(`CSV disimpan ke ${res.filePath}`);
  });
}

export function renderFlowBuilderModal(rt: AppRuntime, editId?: string): string {
  const stepsHtml = flowBuilderSteps
    .map(
      (s, i) => `
      <div class="card" style="padding:10px;margin-bottom:8px;">
        <div class="row-between" style="margin-bottom:6px;">
          <strong>Tahap ${i + 1}</strong>
          <button class="btn btn-sm btn-danger" data-fb-rm-step="${i}" type="button">Hapus</button>
        </div>
        <div class="row-flex" style="margin-bottom:6px;">
          <input class="input" style="flex:1;" data-fb-title="${i}" value="${esc(s.title)}" placeholder="Nama tahap" />
          <select class="select" style="width:210px;" data-fb-pool="${i}">
            <option value="google_pro" ${s.pool === "google_pro" ? "selected" : ""}>Google AI Pro</option>
            <option value="muse_text" ${s.pool === "muse_text" ? "selected" : ""}>Muse Teks</option>
            <option value="muse_video" ${s.pool === "muse_video" ? "selected" : ""}>Muse Video</option>
          </select>
        </div>
        <textarea class="textarea" rows="2" data-fb-inst="${i}" placeholder="Instruksi untuk agen di tahap ini">${esc(s.instruction)}</textarea>
      </div>
    `
    )
    .join("");

  return `
    <div class="modal-backdrop">
      <div class="modal-box" style="max-width:640px;">
        <div class="row-between" style="margin-bottom:12px;">
          <h3 style="margin:0;">${editId ? "Edit Alur Bisnis" : "Buat Alur Bisnis Manual Baru"}</h3>
          <button class="btn btn-sm" id="modal-close-btn" type="button">✕</button>
        </div>
        <div class="field-group">
          <label class="field-label">Nama Alur Bisnis</label>
          <input id="fb-name" class="input" value="${esc(flowBuilderName)}" placeholder="Misal: Konten TikTok Edukasi + Jualan" />
        </div>
        <div class="row-flex">
          <div class="field-group" style="flex:1;">
            <label class="field-label">Label Input Utama</label>
            <input id="fb-input" class="input" value="${esc(flowBuilderInput)}" />
          </div>
          <div class="field-group" style="flex:1;">
            <label class="field-label">Target Kanal / Output</label>
            <input id="fb-target" class="input" value="${esc(flowBuilderTarget)}" />
          </div>
        </div>
        <div class="row-between" style="margin:8px 0;">
          <strong>Tahapan Alur (${flowBuilderSteps.length})</strong>
          <button class="btn btn-sm" id="fb-add-step" type="button">+ Tambah Tahap</button>
        </div>
        ${stepsHtml}
        <div class="row-flex" style="justify-content:flex-end;margin-top:12px;">
          <button class="btn" id="modal-cancel-btn" type="button">Batal</button>
          <button class="btn btn-primary" id="fb-save" type="button">Simpan Alur</button>
        </div>
      </div>
    </div>
  `;
}

export function bindFlowBuilderModalEvents(rt: AppRuntime, editId?: string): void {
  const close = () => {
    rt.modal = null;
    rt.render();
  };
  document.getElementById("modal-close-btn")?.addEventListener("click", close);
  document.getElementById("modal-cancel-btn")?.addEventListener("click", close);

  const syncDrafts = () => {
    const n = document.getElementById("fb-name") as HTMLInputElement | null;
    const inp = document.getElementById("fb-input") as HTMLInputElement | null;
    const tgt = document.getElementById("fb-target") as HTMLInputElement | null;
    if (n) flowBuilderName = n.value;
    if (inp) flowBuilderInput = inp.value;
    if (tgt) flowBuilderTarget = tgt.value;
    flowBuilderSteps.forEach((s, i) => {
      const t = document.querySelector<HTMLInputElement>(`[data-fb-title="${i}"]`);
      const p = document.querySelector<HTMLSelectElement>(`[data-fb-pool="${i}"]`);
      const ins = document.querySelector<HTMLTextAreaElement>(`[data-fb-inst="${i}"]`);
      if (t) s.title = t.value;
      if (p) s.pool = p.value as CustomFlowStep["pool"];
      if (ins) s.instruction = ins.value;
    });
  };

  document.getElementById("fb-add-step")?.addEventListener("click", () => {
    syncDrafts();
    flowBuilderSteps.push({
      title: `Tahap ${flowBuilderSteps.length + 1}`,
      pool: "muse_text",
      instruction: "Lanjutkan hasil dari tahap sebelumnya.",
    });
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-fb-rm-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      syncDrafts();
      if (flowBuilderSteps.length <= 1) return;
      flowBuilderSteps.splice(Number(btn.dataset.fbRmStep), 1);
      rt.render();
    });
  });

  document.getElementById("fb-save")?.addEventListener("click", async () => {
    syncDrafts();
    const name = flowBuilderName.trim() || "Alur Bisnis Baru";
    if (editId) {
      const existing = rt.state.flows.find((f) => f.id === editId);
      if (existing) {
        existing.name = name;
        existing.inputLabel = flowBuilderInput;
        existing.targetNote = flowBuilderTarget;
        existing.steps = flowBuilderSteps.map((s) => ({ ...s }));
      }
    } else {
      const created: BusinessFlow = {
        id: uid("flow"),
        name,
        inputLabel: flowBuilderInput,
        targetNote: flowBuilderTarget,
        steps: flowBuilderSteps.map((s) => ({ ...s })),
      };
      rt.state.flows.push(created);
    }
    await rt.persist();
    rt.modal = null;
    rt.toast(`Alur "${name}" disimpan.`);
    rt.render();
  });
}

export function renderRunFlowModal(rt: AppRuntime, flowId: string): string {
  const flow = rt.state.flows.find((f) => f.id === flowId);
  if (!flow) return "";
  const filesHtml =
    runFlowFiles.length > 0
      ? `<div class="attach-pills">${runFlowFiles
          .map((f, i) => `<span class="attach-pill">🖼 ${esc(f.name)} <button data-rm-rf-file="${i}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`)
          .join("")}</div>`
      : "";

  return `
    <div class="modal-backdrop">
      <div class="modal-box">
        <div class="row-between" style="margin-bottom:10px;">
          <h3 style="margin:0;">Jalankan: ${esc(flow.name)}</h3>
          <button class="btn btn-sm" id="modal-close-btn" type="button">✕</button>
        </div>
        <p class="subtext">Proyek akan dibuka di <strong>Studio Produksi</strong> agar Anda bisa preview hasil, revisi + foto referensi, lalu ACC tiap tahap.</p>
        <div class="field-group">
          <label class="field-label">${esc(flow.inputLabel)}</label>
          <textarea id="rf-brief" class="textarea" rows="4" placeholder="Tulis topik, detail produk, target audiens, atau catatan khusus...">${esc(runFlowBrief)}</textarea>
        </div>
        <div class="field-group">
          <label class="field-label">Foto Referensi / Screenshot (opsional)</label>
          <button class="btn btn-sm" id="rf-pick-files" type="button">+ Pilih Foto / Screenshot</button>
          ${filesHtml}
        </div>
        <div class="row-flex" style="justify-content:flex-end;margin-top:12px;">
          <button class="btn" id="modal-cancel-btn" type="button">Batal</button>
          <button class="btn btn-primary" id="rf-start-btn" type="button">🎬 Buka di Studio Produksi</button>
        </div>
      </div>
    </div>
  `;
}

export function bindRunFlowModalEvents(rt: AppRuntime, flowId: string): void {
  const close = () => {
    rt.modal = null;
    rt.render();
  };
  document.getElementById("modal-close-btn")?.addEventListener("click", close);
  document.getElementById("modal-cancel-btn")?.addEventListener("click", close);

  document.getElementById("rf-brief")?.addEventListener("input", (e) => {
    runFlowBrief = (e.target as HTMLTextAreaElement).value;
  });

  document.getElementById("rf-pick-files")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Foto Referensi / Screenshot" });
    if (picked.length > 0) {
      runFlowFiles.push(...picked);
      rt.render();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-rf-file]").forEach((btn) => {
    btn.addEventListener("click", () => {
      runFlowFiles.splice(Number(btn.dataset.rmRfFile), 1);
      rt.render();
    });
  });

  document.getElementById("rf-start-btn")?.addEventListener("click", async () => {
    const flow = rt.state.flows.find((f) => f.id === flowId);
    if (!flow) return;
    const brief = runFlowBrief.trim() || flow.name;
    const job = createStudioJobFromSteps(rt.state, {
      title: `${flow.name}: ${brief.slice(0, 32)}`,
      sourceType: "flow",
      brief,
      initialFiles: [...runFlowFiles],
      steps: flow.steps.map((s) => ({
        title: s.title,
        pool: s.pool,
        instruction: s.instruction,
      })),
    });
    rt.state.studioJobs.unshift(job);
    await rt.persist();
    rt.modal = null;
    rt.openStudioJob(job.id);
  });
}
