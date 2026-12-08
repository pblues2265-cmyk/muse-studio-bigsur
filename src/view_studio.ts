import type { AppRuntime } from "./app_context";
import { esc, formatTime, poolLabel, uid } from "./presets";
import { notifyAgentDone } from "./sound";
import type { MediaAttachment, StudioJob, StudioStep } from "./types";

let revisionDraftText = "";
let revisionExtraFiles: MediaAttachment[] = [];

function buildStudioStepPrompt(job: StudioJob, stepIdx: number, revisionNote?: string): string {
  const step = job.steps[stepIdx];
  const prevParts: string[] = [];
  for (let i = 0; i < stepIdx; i++) {
    const prev = job.steps[i];
    const approvedText = prev.editedOutputText || prev.versions[prev.activeVersionIndex]?.outputText || "";
    if (approvedText.trim()) {
      prevParts.push(`=== HASIL TAHAP ${i + 1} (${prev.title}) [SUDAH ACC USER] ===\n${approvedText.trim()}`);
    }
  }

  const parts = [
    `PROYEK: ${job.title}`,
    `BRIEF UTAMA:\n${job.brief}`,
    ...prevParts,
    `TUGAS TAHAP ${stepIdx + 1} (${step.title}):\n${step.instruction}`,
  ];

  if (revisionNote && revisionNote.trim()) {
    const lastOut = step.editedOutputText || step.versions[step.activeVersionIndex]?.outputText || "";
    if (lastOut.trim()) {
      parts.push(`HASIL SEBELUMNYA (YANG PERLU DIREVISI):\n${lastOut.trim()}`);
    }
    parts.push(
      `CATATAN REVISI DARI USER (WAJIB IKUTI PERSIS, termasuk jika ada foto referensi baru yang dilampirkan):\n${revisionNote.trim()}`
    );
  }

  parts.push("Berikan hasil yang rapi, siap pakai, dan sesuai arahan user.");
  return parts.join("\n\n");
}

export function renderStudioTab(rt: AppRuntime): string {
  const jobs = rt.state.studioJobs;
  if (!rt.selectedJobId && jobs.length > 0) {
    rt.selectedJobId = jobs[0].id;
  }
  const job = jobs.find((j) => j.id === rt.selectedJobId) || null;

  const jobsListHtml =
    jobs.length === 0
      ? `<div class="empty-state" style="padding:18px;">
           <div style="font-weight:700;color:var(--text);margin-bottom:6px;">Belum ada Proyek Produksi</div>
           <div class="subtext">Jalankan alur dari <strong>Hub Bisnis</strong> (Alur Manual, Affiliate Video, atau Optimasi Shopee), semua otomatis masuk ke Studio ini agar Anda bisa <strong>Preview -> Revisi -> ACC</strong> di setiap tahap!</div>
         </div>`
      : jobs
          .map((j) => {
            const approvedCount = j.steps.filter((s) => s.status === "approved").length;
            const isSel = j.id === job?.id;
            return `
              <div class="acct-card ${isSel ? "active" : ""}" data-job-select="${esc(j.id)}">
                <div class="acct-row-top">
                  <div class="acct-name">${esc(j.title)}</div>
                  <span class="chip ${approvedCount === j.steps.length ? "green" : "blue"}">${approvedCount}/${j.steps.length} ACC</span>
                </div>
                <div class="acct-meta">${esc(j.brief.slice(0, 68))}</div>
                <div class="row-flex" style="margin-top:6px;">
                  <button class="btn btn-sm btn-danger" data-job-del="${esc(j.id)}" type="button">Hapus</button>
                </div>
              </div>
            `;
          })
          .join("");

  if (!job) {
    return `
      <div class="studio-layout">
        <aside class="studio-jobs-col">
          <div class="pane-header">
            <div class="pane-title">Proyek Studio (0)</div>
          </div>
          <div class="scroll-list">${jobsListHtml}</div>
        </aside>
        <section class="studio-stage-col">
          <div class="empty-state" style="margin:60px auto;">
            <h2>Studio Produksi (Preview → Revisi → ACC → Lanjut)</h2>
            <p>Di sini Anda memegang kendali penuh: lihat dulu hasil teks, gambar, atau video dari agen, edit atau kirim catatan revisi + foto referensi sampai cocok, baru klik <strong>ACC &amp; Lanjut</strong> ke tahap berikutnya.</p>
            <button class="btn btn-primary" id="btn-go-hub-from-studio" type="button">🚀 Mulai Proyek dari Hub Bisnis</button>
          </div>
        </section>
      </div>
    `;
  }

  const stepIdx = Math.max(0, Math.min(job.steps.length - 1, job.currentStepIndex));
  const step = job.steps[stepIdx];
  const activeVer = step.versions[step.activeVersionIndex] || null;
  const aiAccounts = rt.state.accounts.filter((a) => a.role !== "publisher");
  const accountOptions = (aiAccounts.length > 0 ? aiAccounts : rt.state.accounts)
    .map(
      (a) =>
        `<option value="${esc(a.id)}" ${a.id === step.accountId ? "selected" : ""}>${esc(a.alias)} (${esc(a.role)})</option>`
    )
    .join("");

  const stepperHtml = job.steps
    .map((s, idx) => {
      const icon =
        s.status === "approved"
          ? "✅"
          : s.status === "running"
            ? "⏳"
            : s.status === "review"
              ? "👀"
              : s.status === "error"
                ? "⚠"
                : `${idx + 1}.`;
      return `<button class="step-pill ${idx === stepIdx ? "current" : ""} ${s.status === "approved" ? "approved" : ""}" data-step-jump="${idx}" type="button">${icon} ${esc(s.title)}</button>`;
    })
    .join("");

  const refPillsHtml =
    step.referenceFiles.length > 0
      ? `<div class="attach-pills">
          ${step.referenceFiles
            .map(
              (f, i) => `<span class="attach-pill">🖼 ${esc(f.name)} <button data-rm-step-ref="${i}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`
            )
            .join("")}
        </div>`
      : `<div class="subtext" style="margin:4px 0 0;">Belum ada foto referensi/screenshot di tahap ini. Klik <strong>+ Foto Referensi</strong> agar hasil agen mengikuti visual yang Anda mau.</div>`;

  const versionTabsHtml =
    step.versions.length > 0
      ? `<div class="row-flex" style="margin-bottom:8px;">
          <span style="font-size:11.5px;color:var(--text-muted);">Versi Hasil:</span>
          ${step.versions
            .map(
              (v, i) =>
                `<button class="btn btn-sm ${i === step.activeVersionIndex ? "btn-primary" : ""}" data-ver-pick="${i}" type="button">v${v.version} (${formatTime(v.createdAt)})</button>`
            )
            .join("")}
        </div>`
      : "";

  const mediaPreviewHtml =
    activeVer && activeVer.media.length > 0
      ? `<div class="media-grid">
          ${activeVer.media
            .map((m) => {
              if (m.kind === "video") {
                return `<div class="media-card">
                  <video controls src="${esc(m.url)}"></video>
                  <div class="row-between">
                    <span style="font-size:11px;">${esc(m.name)}</span>
                    ${step.accountId ? `<button class="btn btn-sm" data-st-dl="${esc(m.url)}" data-st-name="${esc(m.name)}" type="button">⬇ Simpan</button>` : ""}
                  </div>
                </div>`;
              }
              return `<div class="media-card">
                <img src="${esc(m.url)}" alt="${esc(m.name)}" />
                <div class="row-between">
                  <span style="font-size:11px;">${esc(m.name)}</span>
                  ${step.accountId ? `<button class="btn btn-sm" data-st-dl="${esc(m.url)}" data-st-name="${esc(m.name)}" type="button">⬇ Simpan</button>` : ""}
                </div>
              </div>`;
            })
            .join("")}
        </div>`
      : "";

  const isLastStep = stepIdx >= job.steps.length - 1;

  return `
    <div class="studio-layout">
      <aside class="studio-jobs-col">
        <div class="pane-header">
          <div class="pane-title">Proyek Studio (${jobs.length})</div>
        </div>
        <div class="scroll-list">${jobsListHtml}</div>
      </aside>
      <section class="studio-stage-col">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <h2 style="margin:0;font-size:17px;">${esc(job.title)}</h2>
            <div class="subtext" style="margin:2px 0 0;">Brief: ${esc(job.brief)}</div>
          </div>
          <span class="chip blue">Tahap ${stepIdx + 1} dari ${job.steps.length}</span>
        </div>

        <div class="stepper-row">${stepperHtml}</div>

        <div class="card" style="margin-bottom:14px;">
          <div class="card-title">
            <span>Tahap ${stepIdx + 1}: ${esc(step.title)}</span>
            <span class="chip ${step.status === "approved" ? "green" : step.status === "running" ? "amber" : step.status === "error" ? "red" : "blue"}">
              ${step.status === "approved" ? "Sudah ACC ✓" : step.status === "running" ? "Sedang Diproses..." : step.status === "review" ? "Siap Preview & Review" : step.status === "error" ? "Perlu Cek" : "Belum Dijalankan"}
            </span>
          </div>

          <div class="grid-2" style="margin-top:8px;">
            <div class="field-group">
              <label class="field-label">Agen Pelaksana (${esc(poolLabel(step.pool))})</label>
              <select id="st-account-select" class="select">
                <option value="">-- Pilih Akun Agen --</option>
                ${accountOptions}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">Foto Referensi / Screenshot Produk untuk Tahap Ini</label>
              <div class="row-flex">
                <button class="btn btn-sm" id="st-add-ref" type="button">+ Tambah Foto Referensi</button>
                ${step.accountId ? `<button class="btn btn-sm" id="st-open-web" type="button">🌐 Buka Web Agen</button>` : ""}
                ${step.accountId ? `<button class="btn btn-sm" id="st-capture-web" type="button">📥 Ambil Hasil dari Web</button>` : ""}
              </div>
              ${refPillsHtml}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">Instruksi Tahap Ini (bebas diedit sebelum dijalankan)</label>
            <textarea id="st-instruction" class="textarea" rows="3">${esc(step.instruction)}</textarea>
          </div>

          ${step.errorText ? `<div class="chip red" style="margin-bottom:10px;padding:6px 10px;border-radius:8px;white-space:normal;">⚠ ${esc(step.errorText)}</div>` : ""}

          <div class="row-flex">
            <button class="btn btn-primary" id="st-run-btn" ${step.status === "running" ? "disabled" : ""} type="button">
              ${step.status === "running" ? "⏳ Sedang Menjalankan Agen..." : step.versions.length > 0 ? "🔄 Generate Ulang Tahap Ini" : "▶ Jalankan Tahap Ini"}
            </button>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="card-title">
            <span>Preview &amp; Edit Hasil (Sebelum ACC)</span>
            ${activeVer ? `<button class="btn btn-sm" id="st-copy-out" type="button">📋 Salin Teks</button>` : ""}
          </div>
          ${versionTabsHtml}
          <div class="field-group">
            <label class="field-label">Hasil Teks (bisa langsung Anda koreksi/edit manual di sini sebelum ACC)</label>
            <textarea id="st-output-edit" class="textarea" rows="7" placeholder="Hasil dari agen akan muncul di sini. Anda juga bisa klik 'Ambil Hasil dari Web' atau paste/edit manual...">${esc(step.editedOutputText)}</textarea>
          </div>
          ${mediaPreviewHtml}
        </div>

        <div class="card">
          <div class="card-title">Revisi atau ACC ke Tahap Berikutnya</div>
          <div class="field-group">
            <label class="field-label">Catatan Revisi (jika hasil belum sesuai keinginan)</label>
            <textarea id="st-rev-note" class="textarea" rows="2" placeholder="Contoh: ubah hook jadi lebih penasaran, warna desain ikut foto referensi baru ini, durasi lebih singkat...">${esc(revisionDraftText)}</textarea>
          </div>
          ${
            revisionExtraFiles.length > 0
              ? `<div class="attach-pills" style="margin-bottom:8px;">
                  ${revisionExtraFiles
                    .map(
                      (f, i) => `<span class="attach-pill">🖼 Revisi: ${esc(f.name)} <button data-rm-rev-ref="${i}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`
                    )
                    .join("")}
                </div>`
              : ""
          }
          <div class="row-between">
            <div class="row-flex">
              <button class="btn btn-sm" id="st-rev-add-ref" type="button">+ Foto Referensi Revisi</button>
              <button class="btn btn-amber" id="st-send-rev" ${step.status === "running" ? "disabled" : ""} type="button">🔄 Kirim Revisi (Buat v${step.versions.length + 1})</button>
            </div>
            <button class="btn btn-green" id="st-acc-btn" type="button">
              ${isLastStep ? "✅ ACC Final & Kirim ke Auto-Post" : "✅ ACC & Lanjut Tahap Berikutnya →"}
            </button>
          </div>
        </div>
      </section>
    </div>
  `;
}

export function bindStudioTabEvents(rt: AppRuntime): void {
  document.getElementById("btn-go-hub-from-studio")?.addEventListener("click", () => {
    rt.activeTab = "hub";
    rt.render();
  });

  document.querySelectorAll<HTMLElement>("[data-job-select]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      if ((ev.target as HTMLElement).closest("button")) return;
      rt.selectedJobId = el.dataset.jobSelect || null;
      revisionDraftText = "";
      revisionExtraFiles = [];
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-job-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.jobDel;
      if (!id) return;
      if (!confirm("Hapus proyek Studio ini?")) return;
      rt.state.studioJobs = rt.state.studioJobs.filter((j) => j.id !== id);
      if (rt.selectedJobId === id) rt.selectedJobId = rt.state.studioJobs[0]?.id || null;
      await rt.persist();
      rt.render();
    });
  });

  const job = rt.state.studioJobs.find((j) => j.id === rt.selectedJobId);
  if (!job) return;
  const stepIdx = Math.max(0, Math.min(job.steps.length - 1, job.currentStepIndex));
  const step = job.steps[stepIdx];

  document.querySelectorAll<HTMLButtonElement>("[data-step-jump]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      job.currentStepIndex = Number(btn.dataset.stepJump || 0);
      revisionDraftText = "";
      revisionExtraFiles = [];
      await rt.persist();
      rt.render();
    });
  });

  document.getElementById("st-account-select")?.addEventListener("change", async (ev) => {
    step.accountId = (ev.target as HTMLSelectElement).value || null;
    await rt.persist();
    rt.render();
  });

  document.getElementById("st-instruction")?.addEventListener("change", async (ev) => {
    step.instruction = (ev.target as HTMLTextAreaElement).value;
    await rt.persist();
  });

  document.getElementById("st-output-edit")?.addEventListener("input", (ev) => {
    step.editedOutputText = (ev.target as HTMLTextAreaElement).value;
  });
  document.getElementById("st-output-edit")?.addEventListener("blur", async () => {
    await rt.persist();
  });

  document.getElementById("st-rev-note")?.addEventListener("input", (ev) => {
    revisionDraftText = (ev.target as HTMLTextAreaElement).value;
  });

  document.getElementById("st-add-ref")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Foto Referensi / Screenshot" });
    if (picked.length > 0) {
      step.referenceFiles.push(...picked);
      await rt.persist();
      rt.render();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-step-ref]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      step.referenceFiles.splice(Number(btn.dataset.rmStepRef), 1);
      await rt.persist();
      rt.render();
    });
  });

  document.getElementById("st-rev-add-ref")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Foto Referensi Tambahan untuk Revisi" });
    if (picked.length > 0) {
      revisionExtraFiles.push(...picked);
      rt.render();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-rev-ref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      revisionExtraFiles.splice(Number(btn.dataset.rmRevRef), 1);
      rt.render();
    });
  });

  document.getElementById("st-open-web")?.addEventListener("click", () => {
    if (step.accountId) rt.openAccountWeb(step.accountId);
  });

  document.getElementById("st-capture-web")?.addEventListener("click", async () => {
    if (!step.accountId) return;
    const res = await window.museApi.captureLatestFromAccount(step.accountId);
    if (res.ok && (res.text || res.media.length > 0)) {
      const nextVer = step.versions.length + 1;
      step.versions.push({
        version: nextVer,
        promptSent: "(Diambil manual dari halaman Web)",
        outputText: res.text,
        media: res.media,
        createdAt: Date.now(),
      });
      step.activeVersionIndex = step.versions.length - 1;
      step.editedOutputText = res.text;
      step.status = "review";
      step.errorText = undefined;
      await rt.persist();
      rt.toast(`Hasil dari web masuk sebagai v${nextVer}!`);
      rt.render();
    } else {
      rt.toast(res.error || "Belum ada hasil yang terdeteksi di tab web agen tersebut.");
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-ver-pick]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.verPick || 0);
      step.activeVersionIndex = idx;
      step.editedOutputText = step.versions[idx]?.outputText || "";
      await rt.persist();
      rt.render();
    });
  });

  document.getElementById("st-copy-out")?.addEventListener("click", async () => {
    await window.museApi.copyClipboard(step.editedOutputText);
    rt.toast("Hasil teks disalin ke clipboard.");
  });

  document.querySelectorAll<HTMLButtonElement>("[data-st-dl]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!step.accountId) return;
      const res = await window.museApi.downloadMedia(step.accountId, btn.dataset.stDl || "", btn.dataset.stName || "hasil.mp4");
      rt.toast(res.ok ? `Disimpan ke ${res.filePath}` : `Gagal download: ${res.error}`);
    });
  });

  const executeStep = async (isRevision: boolean) => {
    if (!step.accountId) {
      rt.toast("Pilih akun agen terlebih dahulu!");
      return;
    }
    const instEl = document.getElementById("st-instruction") as HTMLTextAreaElement | null;
    if (instEl) step.instruction = instEl.value;

    const note = isRevision ? revisionDraftText.trim() : undefined;
    if (isRevision && !note && revisionExtraFiles.length === 0) {
      rt.toast("Tulis catatan revisi atau tambahkan foto referensi revisi terlebih dahulu.");
      return;
    }

    if (isRevision && revisionExtraFiles.length > 0) {
      step.referenceFiles.push(...revisionExtraFiles);
      revisionExtraFiles = [];
    }

    const prompt = buildStudioStepPrompt(job, stepIdx, note);
    const filePaths = step.referenceFiles.map((f) => f.localPath).filter((p): p is string => Boolean(p));

    step.status = "running";
    step.errorText = undefined;
    await rt.persist();
    rt.render();

    const res = await window.museApi.sendPromptToAccount(step.accountId, prompt, filePaths);
    if (res.ok) {
      const nextVer = step.versions.length + 1;
      step.versions.push({
        version: nextVer,
        promptSent: prompt,
        revisionNote: note,
        outputText: res.text,
        media: res.media || [],
        createdAt: Date.now(),
      });
      step.activeVersionIndex = step.versions.length - 1;
      step.editedOutputText = res.text;
      step.status = "review";
      step.errorText = undefined;
      if (isRevision) revisionDraftText = "";
      notifyAgentDone(
        rt.state.settings,
        `Studio: ${step.title} selesai (v${nextVer})`,
        "Siap preview, revisi, atau ACC ke tahap berikutnya."
      );
      rt.toast(`Tahap ${stepIdx + 1} selesai (v${nextVer})! Silakan preview, revisi, atau ACC.`);
    } else {
      step.status = "error";
      step.errorText = res.error || "Gagal menjalankan agen.";
      rt.toast(step.errorText);
    }

    job.updatedAt = Date.now();
    await rt.persist();
    rt.render();
  };

  document.getElementById("st-run-btn")?.addEventListener("click", () => void executeStep(false));
  document.getElementById("st-send-rev")?.addEventListener("click", () => void executeStep(true));

  document.getElementById("st-acc-btn")?.addEventListener("click", async () => {
    const outEl = document.getElementById("st-output-edit") as HTMLTextAreaElement | null;
    if (outEl) step.editedOutputText = outEl.value;

    step.status = "approved";
    job.updatedAt = Date.now();

    if (stepIdx < job.steps.length - 1) {
      job.currentStepIndex = stepIdx + 1;
      revisionDraftText = "";
      revisionExtraFiles = [];
      await rt.persist();
      rt.toast(`Tahap ${stepIdx + 1} di-ACC! Melanjutkan ke Tahap ${stepIdx + 2}.`);
      rt.render();
    } else {
      // Final ACC -> add to Auto-Post Queue automatically
      const allOutput = job.steps
        .map((s) => s.editedOutputText || s.versions[s.activeVersionIndex]?.outputText || "")
        .filter((t) => t.trim())
        .join("\n\n---\n\n");
      const lastMedia =
        step.versions[step.activeVersionIndex]?.media[0]?.localPath ||
        step.versions[step.activeVersionIndex]?.media[0]?.url ||
        "";

      rt.state.autoPosts.unshift({
        id: uid("post"),
        title: job.title,
        caption: allOutput || job.brief,
        hashtags: "#fyp #rekomendasi #produkviral",
        scheduleNote: "Siap Posting (ACC Studio)",
        mediaPath: lastMedia,
        targetAccountIds: rt.state.accounts.filter((a) => a.role === "publisher").map((a) => a.id),
        status: "queued",
        createdAt: Date.now(),
      });
      await rt.persist();
      rt.toast("Proyek di-ACC Final dan otomatis masuk ke antrean Auto-Post!");
      rt.activeTab = "autopost";
      rt.render();
    }
  });
}
