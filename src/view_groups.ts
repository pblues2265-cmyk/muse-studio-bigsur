import type { AppRuntime } from "./app_context";
import { esc, formatTime, uid } from "./presets";
import { notifyAgentDone } from "./sound";
import type { AgentGroup, GroupMemberConfig, GroupMessage, MediaAttachment } from "./types";

let groupDraftText = "";
let groupDraftAttachments: MediaAttachment[] = [];
let mentionFilter: string | null = null;
let runningGroupAccountIds = new Set<string>();

function getMemberDisplay(rt: AppRuntime, m: GroupMemberConfig): { alias: string; tag: string } {
  const acc = rt.state.accounts.find((a) => a.id === m.accountId);
  const alias = acc ? acc.alias : "Akun Terhapus";
  const tag = (m.roleName || alias).trim().replace(/\s+/g, "_");
  return { alias, tag };
}

function parseMentions(
  rt: AppRuntime,
  group: AgentGroup,
  text: string
): { mentionAll: boolean; targets: GroupMemberConfig[] } {
  if (/@all\b|@semua\b/i.test(text)) {
    return { mentionAll: true, targets: [...group.members] };
  }
  const found: GroupMemberConfig[] = [];
  const lower = text.toLowerCase();
  for (const m of group.members) {
    const { alias, tag } = getMemberDisplay(rt, m);
    const candidates = [
      `@${tag.toLowerCase()}`,
      `@${(m.roleName || "").trim().toLowerCase()}`,
      `@${alias.toLowerCase()}`,
      `@${alias.toLowerCase().replace(/\s+/g, "_")}`,
    ].filter((c) => c.length > 1);
    if (candidates.some((c) => lower.includes(c))) {
      if (!found.some((x) => x.accountId === m.accountId)) {
        found.push(m);
      }
    }
  }
  return { mentionAll: false, targets: found };
}

function buildGroupContextPrompt(
  rt: AppRuntime,
  group: AgentGroup,
  member: GroupMemberConfig,
  userCommand: string
): string {
  const { alias } = getMemberDisplay(rt, member);
  const recent = group.messages
    .filter((m) => m.status === "done" && m.senderType !== "system")
    .slice(-10)
    .map((m) => {
      const who = m.senderType === "user" ? "BOS (User)" : `${m.senderName}${m.roleName ? ` [${m.roleName}]` : ""}`;
      const snippet = m.content.length > 1400 ? `${m.content.slice(0, 1400)}...` : m.content;
      return `${who}:\n${snippet}`;
    })
    .join("\n\n");

  const teammates = group.members
    .map((m) => {
      const d = getMemberDisplay(rt, m);
      return `- ${d.alias} (Peran: ${m.roleName || "Anggota"})`;
    })
    .join("\n");

  return [
    `Anda adalah agen "${alias}" dengan peran "${member.roleName || "Asisten"}" di dalam grup tim "${group.name}".`,
    member.instruction ? `Tugas khusus Anda: ${member.instruction}` : "",
    `Anggota grup lain (sedang standby membaca konteks):\n${teammates}`,
    recent ? `--- RIWAYAT PERCAKAPAN GRUP TERBARU (baca konteks ini) ---\n${recent}\n--- AKHIR RIWAYAT ---` : "",
    `PERINTAH TERBARU UNTUK ANDA:\n${userCommand}`,
    `Jawab langsung dengan hasil terbaik, padat, bahasa Indonesia natural, siap dipakai atau dilanjutkan oleh anggota grup lain bila di-mention nanti.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function renderGroupsTab(rt: AppRuntime): string {
  const groups = rt.state.groups;
  if (!rt.selectedGroupId && groups.length > 0) {
    rt.selectedGroupId = groups[0].id;
  }
  const activeGroup = groups.find((g) => g.id === rt.selectedGroupId) || null;

  const listHtml =
    groups.length === 0
      ? `<div class="empty-state" style="padding:18px;">
           <div style="font-weight:700;color:var(--text);margin-bottom:6px;">Belum ada Grup Tim</div>
           <div class="subtext">Buat grup misal <strong>Grup Konten</strong>, masukkan beberapa agen, lalu perintah pakai <code>@NamaAgen</code> — agen lain otomatis baca &amp; standby menunggu giliran!</div>
         </div>`
      : groups
          .map((g) => {
            const isSel = g.id === activeGroup?.id;
            return `
              <div class="acct-card ${isSel ? "active" : ""}" data-grp-select="${esc(g.id)}">
                <div class="acct-row-top">
                  <div class="acct-name">${esc(g.name)}</div>
                  <span class="chip blue">${g.members.length} agen</span>
                </div>
                <div class="acct-meta">${esc(g.description || "Mode @Mention & Standby")}</div>
                <div class="row-flex" style="margin-top:6px;">
                  <button class="btn btn-sm" data-grp-edit="${esc(g.id)}" type="button">Atur Anggota</button>
                  <button class="btn btn-sm btn-danger" data-grp-del="${esc(g.id)}" type="button">Hapus</button>
                </div>
              </div>
            `;
          })
          .join("");

  let chatColHtml = `
    <div class="empty-state" style="margin:auto;">
      <h2>Grup Tim Multi-Agen (@Mention &amp; Standby)</h2>
      <p>Kumpulkan beberapa akun AI (Muse Video, Muse Teks, Google AI Pro) ke dalam satu grup. Perintahkan 1 agen dengan <code>@NamaPeran</code> — agen lain <strong>ikut membaca hasil percakapan dan standby menunggu perintah berikutnya</strong>.</p>
      <button class="btn btn-primary" id="btn-new-group-empty" type="button">+ Buat Grup Tim Baru</button>
    </div>
  `;

  if (activeGroup) {
    const memberPills = activeGroup.members
      .map((m) => {
        const { alias, tag } = getMemberDisplay(rt, m);
        const busy = runningGroupAccountIds.has(m.accountId);
        return `
          <button class="chip ${busy ? "amber" : "green"}" data-insert-mention="@${esc(tag)} " type="button" style="cursor:pointer;border:none;" title="Klik untuk mention @${esc(tag)} (${esc(alias)})">
            @${esc(tag)} · ${busy ? "Sedang kerja..." : "Standby (baca konteks)"}
          </button>
        `;
      })
      .join("");

    const msgsHtml =
      activeGroup.messages.length === 0
        ? `<div class="msg-bubble system">Grup <strong>${esc(activeGroup.name)}</strong> siap! Ketik <code>@</code> atau klik chip anggota di atas untuk memberi perintah ke agen tertentu. Agen lain akan membaca konteks &amp; menunggu giliran.</div>`
        : activeGroup.messages
            .map((msg) => {
              const cls = msg.senderType === "user" ? "user" : msg.senderType === "system" ? "system" : "";
              const mediaHtml =
                msg.attachments.length > 0
                  ? `<div class="media-grid">
                      ${msg.attachments
                        .map((att) => {
                          if (att.kind === "video") {
                            return `<div class="media-card">
                              <video controls src="${esc(att.url)}"></video>
                              <div class="row-between">
                                <span style="font-size:11px;overflow:hidden;text-overflow:ellipsis;">${esc(att.name)}</span>
                                ${msg.accountId ? `<button class="btn btn-sm" data-dl-media="${esc(att.url)}" data-dl-acct="${esc(msg.accountId)}" data-dl-name="${esc(att.name)}" type="button">⬇ Simpan</button>` : ""}
                              </div>
                            </div>`;
                          }
                          if (att.kind === "image") {
                            return `<div class="media-card">
                              <img src="${esc(att.url)}" alt="${esc(att.name)}" />
                              <div class="row-between">
                                <span style="font-size:11px;overflow:hidden;text-overflow:ellipsis;">${esc(att.name)}</span>
                                ${msg.accountId ? `<button class="btn btn-sm" data-dl-media="${esc(att.url)}" data-dl-acct="${esc(msg.accountId)}" data-dl-name="${esc(att.name)}" type="button">⬇ Simpan</button>` : ""}
                              </div>
                            </div>`;
                          }
                          return `<span class="attach-pill">📎 ${esc(att.name)}</span>`;
                        })
                        .join("")}
                    </div>`
                  : "";

              const actionsHtml =
                msg.senderType === "agent" && msg.status !== "running"
                  ? `<div class="row-flex" style="margin-top:8px;">
                      <button class="btn btn-sm" data-grp-copy="${esc(msg.id)}" type="button">📋 Salin</button>
                      ${msg.accountId ? `<button class="btn btn-sm" data-grp-openweb="${esc(msg.accountId)}" type="button">🌐 Buka Web</button>` : ""}
                      ${msg.accountId ? `<button class="btn btn-sm" data-grp-capture="${esc(msg.id)}" data-grp-acct="${esc(msg.accountId)}" type="button">📥 Ambil Ulang dari Web</button>` : ""}
                      <button class="btn btn-sm" data-grp-autopost="${esc(msg.id)}" type="button">📤 Kirim ke Auto-Post</button>
                    </div>`
                  : "";

              return `
                <div class="msg-bubble ${cls}">
                  ${
                    msg.senderType !== "system"
                      ? `<div class="msg-head">
                          <span class="msg-sender">${esc(msg.senderName)}${msg.roleName ? ` <span class="chip blue">${esc(msg.roleName)}</span>` : ""}</span>
                          <span>${formatTime(msg.createdAt)} ${msg.status === "running" ? "· ⏳ Memproses..." : msg.status === "error" ? "· ⚠ Error" : ""}</span>
                        </div>`
                      : ""
                  }
                  <div>${esc(msg.status === "error" && msg.errorText ? msg.errorText : msg.content)}</div>
                  ${mediaHtml}
                  ${actionsHtml}
                </div>
              `;
            })
            .join("");

    // Mention popup candidates
    let mentionPopupHtml = "";
    if (mentionFilter !== null) {
      const q = mentionFilter.toLowerCase();
      const items = [
        ...activeGroup.members.map((m) => {
          const d = getMemberDisplay(rt, m);
          return { tag: d.tag, sub: `${d.alias} · ${m.roleName || "Anggota"}` };
        }),
        { tag: "all", sub: "Perintahkan semua anggota grup sekaligus" },
      ].filter((it) => it.tag.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q));

      if (items.length > 0) {
        mentionPopupHtml = `
          <div class="mention-popup">
            ${items
              .map(
                (it) => `<button class="mention-item" data-pick-mention="${esc(it.tag)}" type="button">
                  <strong>@${esc(it.tag)}</strong>
                  <span style="color:var(--text-muted);font-size:11px;">${esc(it.sub)}</span>
                </button>`
              )
              .join("")}
          </div>
        `;
      }
    }

    const draftAttachHtml =
      groupDraftAttachments.length > 0
        ? `<div class="attach-pills">
            ${groupDraftAttachments
              .map(
                (f, idx) => `<span class="attach-pill">📎 ${esc(f.name)} <button data-rm-grp-attach="${idx}" type="button" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button></span>`
              )
              .join("")}
          </div>`
        : "";

    chatColHtml = `
      <div class="pane-header" style="background:var(--bg-panel);">
        <div>
          <div class="pane-title">${esc(activeGroup.name)}</div>
          <div class="subtext" style="margin:0;">Ketik <code>@NamaAgen</code> untuk perintah terarah — agen lain otomatis baca &amp; standby</div>
        </div>
        <div class="row-flex">
          <button class="btn btn-sm" id="btn-grp-clear-chat" type="button">Bersihkan Chat</button>
          <button class="btn btn-sm" data-grp-edit="${esc(activeGroup.id)}" type="button">⚙ Anggota</button>
        </div>
      </div>
      <div class="standby-bar">
        <span style="font-size:11px;color:var(--text-muted);font-weight:600;">Tim (klik untuk @mention):</span>
        ${memberPills || `<span class="subtext" style="margin:0;">Belum ada anggota. Klik ⚙ Anggota.</span>`}
      </div>
      <div id="group-chat-scroll" class="chat-messages">${msgsHtml}</div>
      <div class="composer-wrap">
        ${mentionPopupHtml}
        ${draftAttachHtml}
        <div class="row-flex" style="align-items:flex-end;margin-top:6px;">
          <button class="btn" id="btn-grp-attach" type="button" title="Lampirkan foto referensi / screenshot">📎 Foto</button>
          <textarea id="grp-composer" class="textarea" rows="2" style="flex:1;min-height:44px;" placeholder="Contoh: @Riset buatkan 5 ide konten viral... (lalu nanti: @Script tulis naskah ide no 2)">${esc(groupDraftText)}</textarea>
          <button class="btn btn-primary" id="btn-grp-send" type="button">Kirim ↵</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="group-layout">
      <aside class="group-list-col">
        <div class="pane-header">
          <div class="pane-title">Grup Tim (${groups.length})</div>
          <button class="btn btn-sm btn-primary" id="btn-new-group" type="button">+ Grup</button>
        </div>
        <div class="scroll-list">${listHtml}</div>
      </aside>
      <section class="group-chat-col">${chatColHtml}</section>
    </div>
  `;
}

export function bindGroupsTabEvents(rt: AppRuntime): void {
  const openNew = () => {
    rt.modal = { kind: "group" };
    rt.render();
  };
  document.getElementById("btn-new-group")?.addEventListener("click", openNew);
  document.getElementById("btn-new-group-empty")?.addEventListener("click", openNew);

  document.querySelectorAll<HTMLElement>("[data-grp-select]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      if ((ev.target as HTMLElement).closest("button")) return;
      rt.selectedGroupId = el.dataset.grpSelect || null;
      mentionFilter = null;
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rt.modal = { kind: "group", editId: btn.dataset.grpEdit };
      rt.render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.grpDel;
      if (!id) return;
      if (!confirm("Hapus grup tim ini?")) return;
      rt.state.groups = rt.state.groups.filter((g) => g.id !== id);
      if (rt.selectedGroupId === id) rt.selectedGroupId = rt.state.groups[0]?.id || null;
      await rt.persist();
      rt.render();
    });
  });

  const activeGroup = rt.state.groups.find((g) => g.id === rt.selectedGroupId) || null;
  if (!activeGroup) return;

  const scrollEl = document.getElementById("group-chat-scroll");
  if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;

  const composer = document.getElementById("grp-composer") as HTMLTextAreaElement | null;
  if (composer) {
    composer.addEventListener("input", () => {
      groupDraftText = composer.value;
      const beforeCursor = composer.value.slice(0, composer.selectionStart || composer.value.length);
      const match = beforeCursor.match(/@([a-zA-Z0-9_-]*)$/);
      const nextFilter = match ? match[1] : null;
      if (nextFilter !== mentionFilter) {
        mentionFilter = nextFilter;
        rt.render();
        const fresh = document.getElementById("grp-composer") as HTMLTextAreaElement | null;
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      }
    });

    composer.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        void sendGroupCommand(rt, activeGroup);
      }
    });
  }

  document.querySelectorAll<HTMLButtonElement>("[data-insert-mention]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const insert = btn.dataset.insertMention || "";
      groupDraftText = (groupDraftText ? `${groupDraftText.trimEnd()} ` : "") + insert;
      mentionFilter = null;
      rt.render();
      const fresh = document.getElementById("grp-composer") as HTMLTextAreaElement | null;
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(fresh.value.length, fresh.value.length);
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-pick-mention]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tag = btn.dataset.pickMention || "";
      groupDraftText = groupDraftText.replace(/@([a-zA-Z0-9_-]*)$/, `@${tag} `);
      mentionFilter = null;
      rt.render();
      const fresh = document.getElementById("grp-composer") as HTMLTextAreaElement | null;
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(fresh.value.length, fresh.value.length);
      }
    });
  });

  document.getElementById("btn-grp-attach")?.addEventListener("click", async () => {
    const picked = await window.museApi.pickFiles({ title: "Pilih Foto Referensi / Screenshot untuk Grup" });
    if (picked.length > 0) {
      groupDraftAttachments = [...groupDraftAttachments, ...picked];
      rt.render();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-grp-attach]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.rmGrpAttach);
      groupDraftAttachments.splice(idx, 1);
      rt.render();
    });
  });

  document.getElementById("btn-grp-send")?.addEventListener("click", () => {
    void sendGroupCommand(rt, activeGroup);
  });

  document.getElementById("btn-grp-clear-chat")?.addEventListener("click", async () => {
    if (!confirm("Bersihkan semua riwayat chat grup ini?")) return;
    activeGroup.messages = [];
    await rt.persist();
    rt.render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const msg = activeGroup.messages.find((m) => m.id === btn.dataset.grpCopy);
      if (msg) {
        await window.museApi.copyClipboard(msg.content);
        rt.toast("Pesan disalin ke clipboard.");
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-openweb]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.grpOpenweb) rt.openAccountWeb(btn.dataset.grpOpenweb);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-capture]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const msgId = btn.dataset.grpCapture;
      const acctId = btn.dataset.grpAcct;
      if (!msgId || !acctId) return;
      const res = await window.museApi.captureLatestFromAccount(acctId);
      const msg = activeGroup.messages.find((m) => m.id === msgId);
      if (msg && res.ok) {
        msg.content = res.text || msg.content;
        msg.attachments = res.media.length > 0 ? res.media : msg.attachments;
        msg.status = "done";
        msg.errorText = undefined;
        await rt.persist();
        rt.toast("Hasil terbaru dari web berhasil ditarik ke grup!");
        rt.render();
      } else {
        rt.toast(res.error || "Gagal menarik hasil dari web.");
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-grp-autopost]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const msg = activeGroup.messages.find((m) => m.id === btn.dataset.grpAutopost);
      if (!msg) return;
      rt.state.autoPosts.unshift({
        id: uid("post"),
        title: `Dari ${activeGroup.name} (${msg.senderName})`,
        caption: msg.content,
        hashtags: "#fyp #konten #bisnis",
        scheduleNote: "Siap Posting",
        mediaPath: msg.attachments[0]?.localPath || msg.attachments[0]?.url || "",
        targetAccountIds: rt.state.accounts.filter((a) => a.role === "publisher").map((a) => a.id),
        status: "queued",
        createdAt: Date.now(),
      });
      await rt.persist();
      rt.toast("Masuk ke antrean Auto-Post!");
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-dl-media]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const url = btn.dataset.dlMedia || "";
      const acct = btn.dataset.dlAcct || "";
      const name = btn.dataset.dlName || "media.png";
      const res = await window.museApi.downloadMedia(acct, url, name);
      rt.toast(res.ok ? `Disimpan ke ${res.filePath}` : `Gagal download: ${res.error}`);
    });
  });
}

async function sendGroupCommand(rt: AppRuntime, group: AgentGroup): Promise<void> {
  const text = groupDraftText.trim();
  if (!text) return;
  if (group.members.length === 0) {
    rt.toast("Tambahkan minimal 1 anggota agen ke grup terlebih dahulu.");
    return;
  }

  const { targets } = parseMentions(rt, group, text);
  const files = [...groupDraftAttachments];
  const filePaths = files.map((f) => f.localPath).filter((p): p is string => Boolean(p));

  const userMsg: GroupMessage = {
    id: uid("gmsg"),
    senderType: "user",
    senderName: "Anda",
    content: text,
    attachments: files,
    mentionedAccountIds: targets.map((t) => t.accountId),
    status: "done",
    createdAt: Date.now(),
  };
  group.messages.push(userMsg);
  group.updatedAt = Date.now();
  groupDraftText = "";
  groupDraftAttachments = [];
  mentionFilter = null;

  if (targets.length === 0) {
    group.messages.push({
      id: uid("gmsg"),
      senderType: "system",
      senderName: "Sistem",
      content:
        "Catatan tersimpan di konteks grup. Semua agen sedang standby membaca pesan ini — sebutkan @NamaAgen (atau klik chip di atas) untuk memerintahkan agen tertentu.",
      attachments: [],
      mentionedAccountIds: [],
      status: "done",
      createdAt: Date.now(),
    });
    await rt.persist();
    rt.render();
    return;
  }

  // Create placeholder messages for each mentioned target
  const pendingPairs: Array<{ member: GroupMemberConfig; msg: GroupMessage; prompt: string }> = [];
  for (const m of targets) {
    const { alias } = getMemberDisplay(rt, m);
    const prompt = buildGroupContextPrompt(rt, group, m, text);
    const placeholder: GroupMessage = {
      id: uid("gmsg"),
      senderType: "agent",
      accountId: m.accountId,
      senderName: alias,
      roleName: m.roleName,
      content: "Sedang memproses perintah di sesi Chromium...",
      attachments: [],
      mentionedAccountIds: [],
      status: "running",
      createdAt: Date.now(),
    };
    group.messages.push(placeholder);
    runningGroupAccountIds.add(m.accountId);
    pendingPairs.push({ member: m, msg: placeholder, prompt });
  }

  await rt.persist();
  rt.render();

  // Execute sequentially to protect MacBook Pro 2013 RAM & keep Chromium smooth
  for (const item of pendingPairs) {
    const res = await window.museApi.sendPromptToAccount(item.member.accountId, item.prompt, filePaths);
    runningGroupAccountIds.delete(item.member.accountId);
    if (res.ok) {
      item.msg.content = res.text;
      item.msg.attachments = res.media || [];
      item.msg.status = "done";
      notifyAgentDone(rt.state.settings, `${item.msg.senderName} selesai menjawab`, res.text || "Media baru siap dilihat.");
    } else {
      item.msg.status = "error";
      item.msg.errorText = res.error || "Gagal mendapatkan balasan.";
      item.msg.content = item.msg.errorText;
    }
    group.updatedAt = Date.now();
    await rt.persist();
    rt.render();
  }
}

export function renderGroupModal(rt: AppRuntime, editId?: string): string {
  const existing = editId ? rt.state.groups.find((g) => g.id === editId) : null;
  const aiAccounts = rt.state.accounts.filter((a) => a.role !== "publisher");
  const allAccounts = aiAccounts.length > 0 ? aiAccounts : rt.state.accounts;

  const memberMap = new Map<string, GroupMemberConfig>();
  if (existing) {
    for (const m of existing.members) memberMap.set(m.accountId, m);
  }

  const rowsHtml =
    allAccounts.length === 0
      ? `<div class="subtext">Belum ada akun AI. Tambahkan akun Muse / Google AI Pro di tab <strong>Akun &amp; Web</strong> terlebih dahulu.</div>`
      : allAccounts
          .map((acc) => {
            const existingMem = memberMap.get(acc.id);
            const checked = Boolean(existingMem);
            const defaultRole =
              existingMem?.roleName ||
              (acc.role === "google_pro" ? "Riset" : acc.role === "muse_video" ? "Video" : "Script");
            return `
              <div class="card" style="padding:10px;margin-bottom:8px;">
                <label class="row-flex" style="cursor:pointer;">
                  <input type="checkbox" data-gm-check="${esc(acc.id)}" ${checked ? "checked" : ""} />
                  <strong>${esc(acc.alias)}</strong>
                  <span class="chip">${esc(acc.role)}</span>
                </label>
                <div class="row-flex" style="margin-top:6px;">
                  <input class="input" style="width:150px;" data-gm-role="${esc(acc.id)}" value="${esc(defaultRole)}" placeholder="Nama @mention (mis: Riset)" />
                  <input class="input" style="flex:1;" data-gm-inst="${esc(acc.id)}" value="${esc(existingMem?.instruction || "")}" placeholder="Tugas khusus (opsional)" />
                </div>
              </div>
            `;
          })
          .join("");

  return `
    <div class="modal-backdrop">
      <div class="modal-box" style="max-width:620px;">
        <div class="row-between" style="margin-bottom:12px;">
          <h3 style="margin:0;">${existing ? "Atur Grup Tim" : "Buat Grup Tim Baru (@Mention & Standby)"}</h3>
          <button class="btn btn-sm" id="modal-close-btn" type="button">✕</button>
        </div>

        <div class="field-group">
          <label class="field-label">Nama Grup (contoh: Grup Konten YouTube, Grup Affiliate, Grup Shopee)</label>
          <input id="grp-form-name" class="input" value="${esc(existing?.name || "")}" placeholder="Grup Konten" />
        </div>

        <div class="field-group">
          <label class="field-label">Deskripsi Singkat</label>
          <input id="grp-form-desc" class="input" value="${esc(existing?.description || "Perintah pakai @NamaPeran, agen lain membaca & standby")}" />
        </div>

        <div class="field-group">
          <label class="field-label">Pilih Anggota Agen &amp; Nama @Mention-nya</label>
          ${rowsHtml}
        </div>

        <div class="row-flex" style="justify-content:flex-end;margin-top:12px;">
          <button class="btn" id="modal-cancel-btn" type="button">Batal</button>
          <button class="btn btn-primary" id="grp-form-save" type="button">Simpan Grup</button>
        </div>
      </div>
    </div>
  `;
}

export function bindGroupModalEvents(rt: AppRuntime, editId?: string): void {
  const close = () => {
    rt.modal = null;
    rt.render();
  };
  document.getElementById("modal-close-btn")?.addEventListener("click", close);
  document.getElementById("modal-cancel-btn")?.addEventListener("click", close);

  document.getElementById("grp-form-save")?.addEventListener("click", async () => {
    const name = (document.getElementById("grp-form-name") as HTMLInputElement).value.trim() || "Grup Konten";
    const desc = (document.getElementById("grp-form-desc") as HTMLInputElement).value.trim();

    const members: GroupMemberConfig[] = [];
    document.querySelectorAll<HTMLInputElement>("[data-gm-check]").forEach((cb) => {
      if (!cb.checked) return;
      const accountId = cb.dataset.gmCheck!;
      const roleInput = document.querySelector<HTMLInputElement>(`[data-gm-role="${accountId}"]`);
      const instInput = document.querySelector<HTMLInputElement>(`[data-gm-inst="${accountId}"]`);
      members.push({
        accountId,
        roleName: (roleInput?.value || "Agen").trim(),
        instruction: (instInput?.value || "").trim(),
      });
    });

    if (members.length === 0) {
      rt.toast("Pilih minimal 1 akun agen untuk masuk ke grup.");
      return;
    }

    const now = Date.now();
    if (editId) {
      const existing = rt.state.groups.find((g) => g.id === editId);
      if (existing) {
        existing.name = name;
        existing.description = desc;
        existing.members = members;
        existing.updatedAt = now;
      }
    } else {
      const created: AgentGroup = {
        id: uid("grp"),
        name,
        description: desc,
        members,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      rt.state.groups.unshift(created);
      rt.selectedGroupId = created.id;
    }

    await rt.persist();
    rt.modal = null;
    rt.toast(`Grup "${name}" disimpan dengan ${members.length} agen.`);
    rt.render();
  });
}
