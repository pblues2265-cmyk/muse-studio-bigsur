import type { AppSettings } from "./types";

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    if (!sharedCtx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playTonePreset(preset: AppSettings["soundPreset"], volumePercent: number): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = Math.max(0.02, Math.min(1, (volumePercent ?? 85) / 100)) * 0.35;
  const now = ctx.currentTime;

  const scheduleNote = (freq: number, startOffset: number, dur: number, type: OscillatorType = "sine") => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + dur + 0.02);
  };

  if (preset === "glass") {
    scheduleNote(1046.5, 0, 0.28, "sine");
    scheduleNote(1318.5, 0.09, 0.36, "triangle");
  } else if (preset === "ping") {
    scheduleNote(880, 0, 0.22, "sine");
    scheduleNote(1760, 0.06, 0.28, "sine");
  } else if (preset === "chime") {
    scheduleNote(523.25, 0, 0.25, "sine");
    scheduleNote(659.25, 0.1, 0.25, "sine");
    scheduleNote(783.99, 0.2, 0.4, "sine");
  } else {
    // pop
    scheduleNote(600, 0, 0.09, "triangle");
    scheduleNote(920, 0.05, 0.14, "sine");
  }
}

export function notifyAgentDone(settings: AppSettings, title: string, body: string): void {
  if (settings.soundEnabled) {
    playTonePreset(settings.soundPreset || "glass", settings.soundVolume ?? 85);
  }
  if (settings.desktopNotifyEnabled && "Notification" in window) {
    try {
      if (Notification.permission === "granted") {
        new Notification(title, { body: body.slice(0, 140) });
      } else if (Notification.permission !== "denied") {
        Notification.requestPermission().then((perm) => {
          if (perm === "granted") {
            new Notification(title, { body: body.slice(0, 140) });
          }
        });
      }
    } catch {
      // ignore desktop notification errors
    }
  }
}
