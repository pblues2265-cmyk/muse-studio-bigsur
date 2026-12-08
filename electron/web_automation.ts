import type { WebContents } from "electron";
import type { MediaAttachment, PromptRunResult } from "./types";

/**
 * Helper to sleep inside main process.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Attach local reference files to the page's <input type="file"> using Chromium CDP.
 * Works reliably on Meta AI / Muse, Google Gemini, ChatGPT, and standard web apps.
 */
async function attachFilesViaCdp(wc: WebContents, filePaths: string[]): Promise<boolean> {
  if (!filePaths || filePaths.length === 0) return false;
  let attachedDebugger = false;
  try {
    if (!wc.debugger.isAttached()) {
      wc.debugger.attach("1.3");
      attachedDebugger = true;
    }
    const { root } = await wc.debugger.sendCommand("DOM.getDocument", { depth: -1, pierce: true });
    // Find any file input on the page
    const queryRes = await wc.debugger.sendCommand("DOM.querySelectorAll", {
      nodeId: root.nodeId,
      selector: 'input[type="file"]',
    });
    const nodeIds: number[] = queryRes?.nodeIds || [];
    if (nodeIds.length === 0) {
      // Try clicking an upload/attach button first to reveal hidden file input
      await wc.executeJavaScript(`(() => {
        const btns = Array.from(document.querySelectorAll('button, [role="button"], label'));
        const target = btns.find((el) => {
          const t = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.textContent || '')).toLowerCase();
          return /upload|attach|image|photo|media|file|gambar|lampir|tambah file|add file/.test(t);
        });
        if (target) target.click();
      })()`).catch(() => {});
      await sleep(500);
      const retryDoc = await wc.debugger.sendCommand("DOM.getDocument", { depth: -1, pierce: true });
      const retryRes = await wc.debugger.sendCommand("DOM.querySelectorAll", {
        nodeId: retryDoc.root.nodeId,
        selector: 'input[type="file"]',
      });
      if (retryRes?.nodeIds?.length > 0) {
        await wc.debugger.sendCommand("DOM.setFileInputFiles", {
          nodeId: retryRes.nodeIds[0],
          files: filePaths,
        });
        await sleep(900);
        return true;
      }
      return false;
    }

    // Prefer file input accepting images/media
    let chosenNodeId = nodeIds[0];
    for (const nid of nodeIds) {
      try {
        const attrs = await wc.debugger.sendCommand("DOM.getAttributes", { nodeId: nid });
        const list: string[] = attrs?.attributes || [];
        const acceptIdx = list.indexOf("accept");
        if (acceptIdx >= 0 && /image|video|\*/i.test(list[acceptIdx + 1] || "")) {
          chosenNodeId = nid;
          break;
        }
      } catch {
        // ignore
      }
    }

    await wc.debugger.sendCommand("DOM.setFileInputFiles", {
      nodeId: chosenNodeId,
      files: filePaths,
    });
    await sleep(900);
    return true;
  } catch {
    return false;
  } finally {
    if (attachedDebugger) {
      try {
        wc.debugger.detach();
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Snapshot current assistant output + media on the page so we can detect NEW output after sending a prompt.
 */
const EXTRACT_PAGE_STATE_JS = `(() => {
  const url = location.href.toLowerCase();
  const bodyText = (document.body && document.body.innerText || '').trim();
  const isLoginLike = (
    /\\/login|\\/signin|accounts\\.google\\.com\\/v3\\/signin|facebook\\.com\\/login|auth\\./i.test(url) ||
    (
      !document.querySelector('textarea, [contenteditable="true"], [role="textbox"]') &&
      /sign in|log in|masuk|continue with|lanjutkan dengan/i.test(bodyText.slice(0, 800))
    )
  );

  // Collect candidate assistant message blocks across Muse/Meta AI, Gemini, ChatGPT, Claude, generic
  const selectors = [
    'model-response .markdown',
    'model-response message-content',
    'model-response',
    '[data-message-author-role="assistant"]',
    '[data-testid*="assistant"]',
    '[data-testid*="bot"]',
    '[data-testid*="response"]',
    '[class*="assistant" i]',
    '[class*="response" i] .markdown',
    'article',
    '.prose',
    '[role="article"]',
  ];

  let blocks = [];
  for (const sel of selectors) {
    const found = Array.from(document.querySelectorAll(sel))
      .map((el) => (el.innerText || '').trim())
      .filter((t) => t.length > 8);
    if (found.length > 0) {
      blocks = found;
      break;
    }
  }

  // Fallback: collect visible main paragraphs
  if (blocks.length === 0) {
    const main = document.querySelector('main') || document.body;
    if (main) {
      const chunks = (main.innerText || '')
        .split(/\\n{2,}/)
        .map((s) => s.trim())
        .filter((s) => s.length > 15);
      blocks = chunks;
    }
  }

  // Collect generated images & videos (filter out tiny icons/avatars)
  const media = [];
  const seen = new Set();
  for (const vid of Array.from(document.querySelectorAll('video'))) {
    const src = vid.currentSrc || vid.src || (vid.querySelector('source') && vid.querySelector('source').src) || '';
    if (src && !seen.has(src)) {
      seen.add(src);
      media.push({ kind: 'video', url: src, name: 'video-hasil.mp4' });
    }
  }
  for (const img of Array.from(document.querySelectorAll('img'))) {
    const src = img.currentSrc || img.src || '';
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (src && !seen.has(src) && (w >= 180 || h >= 180) && !/avatar|profile|logo|icon/i.test((img.alt || '') + ' ' + src)) {
      seen.add(src);
      media.push({ kind: 'image', url: src, name: (img.alt || 'gambar-hasil').slice(0, 40) + '.png' });
    }
  }

  // Check if page looks like it is currently generating/streaming
  const stopBtn = Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => {
    const t = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).toLowerCase();
    return /stop generating|stop response|hentikan|cancel generation|generating/.test(t);
  });

  return {
    url: location.href,
    isLoginLike,
    blockCount: blocks.length,
    lastBlock: blocks.length > 0 ? blocks[blocks.length - 1] : '',
    allBlocksTail: blocks.slice(-3).join('\\n\\n---\\n\\n'),
    media,
    isGenerating: stopBtn,
  };
})()`;

/**
 * Inject prompt text into the active AI chat composer and press Send / Enter.
 */
function buildInjectPromptJs(promptText: string): string {
  const escaped = JSON.stringify(promptText);
  return `(() => {
    const text = ${escaped};
    const candidates = [
      ...Array.from(document.querySelectorAll('rich-textarea [contenteditable="true"]')),
      ...Array.from(document.querySelectorAll('div[contenteditable="true"][role="textbox"]')),
      ...Array.from(document.querySelectorAll('[contenteditable="true"]')),
      ...Array.from(document.querySelectorAll('textarea')),
    ].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 40 && rect.height > 16 && !el.disabled;
    });

    if (candidates.length === 0) {
      return { ok: false, reason: 'Kolom input chat tidak ditemukan. Pastikan akun sudah login di halaman chat.' };
    }

    // Pick the lowest visible composer on screen (chat input is typically at the bottom)
    candidates.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
    const input = candidates[0];
    input.focus();

    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
      if (proto && proto.set) {
        proto.set.call(input, text);
      } else {
        input.value = text;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // contenteditable (Gemini, Meta AI, Muse, Claude)
      try {
        document.execCommand('selectAll', false);
        document.execCommand('insertText', false, text);
      } catch {
        input.textContent = text;
      }
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    }

    // Try clicking a visible Send button first
    const sendBtns = Array.from(document.querySelectorAll('button, [role="button"]')).filter((b) => {
      const r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
      const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '')).toLowerCase();
      return /send|kirim|submit|generate|buat|arrow_up|paper-plane/.test(label);
    });

    if (sendBtns.length > 0) {
      sendBtns[sendBtns.length - 1].click();
      return { ok: true, method: 'button' };
    }

    // Fallback: press Enter
    const evInit = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    input.dispatchEvent(new KeyboardEvent('keydown', evInit));
    input.dispatchEvent(new KeyboardEvent('keypress', evInit));
    input.dispatchEvent(new KeyboardEvent('keyup', evInit));
    return { ok: true, method: 'enter' };
  })()`;
}

/**
 * Send a prompt (and optional local reference files) into a loaded Chromium WebContents,
 * wait for the AI response to stabilize, and return extracted text + generated media.
 */
export async function runPromptInWebContents(
  wc: WebContents,
  promptText: string,
  referenceFilePaths: string[],
  timeoutSec: number
): Promise<PromptRunResult> {
  try {
    // Wait briefly if page is still loading
    let waitLoad = 0;
    while (wc.isLoading() && waitLoad < 25) {
      await sleep(400);
      waitLoad++;
    }

    const before: {
      url: string;
      isLoginLike: boolean;
      blockCount: number;
      lastBlock: string;
      media: MediaAttachment[];
    } = await wc.executeJavaScript(EXTRACT_PAGE_STATE_JS);

    if (before.isLoginLike) {
      return {
        ok: false,
        text: "",
        media: [],
        needsLogin: true,
        error: "Akun ini belum login. Klik 'Buka Web' untuk login 1x (sesi akan tersimpan permanen di Chromium).",
      };
    }

    if (referenceFilePaths.length > 0) {
      await attachFilesViaCdp(wc, referenceFilePaths);
    }

    const injectRes: { ok: boolean; reason?: string } = await wc.executeJavaScript(
      buildInjectPromptJs(promptText)
    );
    if (!injectRes || !injectRes.ok) {
      return {
        ok: false,
        text: "",
        media: [],
        error: injectRes?.reason || "Gagal memasukkan prompt ke halaman web.",
      };
    }

    const beforeMediaSet = new Set((before.media || []).map((m) => m.url));
    const maxMs = Math.max(20, Math.min(240, timeoutSec || 90)) * 1000;
    const startMs = Date.now();
    let lastSeenText = "";
    let stableTicks = 0;
    let sawChange = false;

    while (Date.now() - startMs < maxMs) {
      await sleep(1500);
      if (wc.isDestroyed()) {
        return { ok: false, text: "", media: [], error: "Tab web ditutup saat proses berjalan." };
      }

      const cur: {
        blockCount: number;
        lastBlock: string;
        media: MediaAttachment[];
        isGenerating: boolean;
      } = await wc.executeJavaScript(EXTRACT_PAGE_STATE_JS);

      const newMedia = (cur.media || []).filter((m) => !beforeMediaSet.has(m.url));
      const textChanged =
        cur.lastBlock &&
        cur.lastBlock !== before.lastBlock &&
        cur.lastBlock !== promptText.trim();

      if (textChanged || newMedia.length > 0 || cur.blockCount > before.blockCount) {
        sawChange = true;
      }

      if (sawChange) {
        if (!cur.isGenerating && cur.lastBlock === lastSeenText && (cur.lastBlock.length > 0 || newMedia.length > 0)) {
          stableTicks++;
          if (stableTicks >= 2) {
            return {
              ok: true,
              text: cur.lastBlock || "(Media berhasil dibuat — lihat preview di bawah)",
              media: newMedia.length > 0 ? newMedia : cur.media.slice(-4),
            };
          }
        } else {
          lastSeenText = cur.lastBlock;
          stableTicks = 0;
        }
      }
    }

    // Timeout reached — return whatever we captured
    const finalState: { lastBlock: string; media: MediaAttachment[] } = await wc.executeJavaScript(
      EXTRACT_PAGE_STATE_JS
    );
    const finalNewMedia = (finalState.media || []).filter((m) => !beforeMediaSet.has(m.url));
    if (sawChange && (finalState.lastBlock || finalNewMedia.length > 0)) {
      return {
        ok: true,
        text: finalState.lastBlock || "(Hasil media ditemukan — klik Buka Web jika masih merender)",
        media: finalNewMedia,
      };
    }

    return {
      ok: false,
      text: "",
      media: [],
      error:
        "Prompt sudah dikirim, tapi balasan belum terdeteksi otomatis. Klik 'Buka Web' untuk melihat langsung lalu klik 'Ambil Hasil dari Web'.",
    };
  } catch (err) {
    return {
      ok: false,
      text: "",
      media: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Grab the latest assistant text & generated media currently visible in the account's WebContents.
 * Great manual fallback if a site takes longer to render video or user interacted directly in WebView.
 */
export async function captureLatestFromWebContents(wc: WebContents): Promise<PromptRunResult> {
  try {
    const state: { lastBlock: string; media: MediaAttachment[] } = await wc.executeJavaScript(
      EXTRACT_PAGE_STATE_JS
    );
    return {
      ok: true,
      text: state.lastBlock || "",
      media: (state.media || []).slice(-6),
    };
  } catch (err) {
    return {
      ok: false,
      text: "",
      media: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
