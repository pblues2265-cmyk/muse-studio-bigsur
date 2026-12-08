import type { AccountRole, PlatformPresetId } from "./types";

export interface PlatformPreset {
  id: PlatformPresetId;
  name: string;
  shortName: string;
  defaultUrl: string;
  defaultRole: AccountRole;
  badgeColor: string;
  hint: string;
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  {
    id: "muse",
    name: "Muse AI",
    shortName: "Muse",
    defaultUrl: "https://muse.ai/",
    defaultRole: "muse_video",
    badgeColor: "#3b82f6",
    hint: "AI Video & Teks (https://muse.ai/ — login tersimpan permanen di Chromium)",
  },
  {
    id: "gemini",
    name: "Google AI Pro (Gemini)",
    shortName: "Gemini",
    defaultUrl: "https://gemini.google.com/app",
    defaultRole: "google_pro",
    badgeColor: "#8b5cf6",
    hint: "Vision screenshot kompetitor, riset, desain & struktur konten",
  },
  {
    id: "youtube_studio",
    name: "YouTube Studio",
    shortName: "YT",
    defaultUrl: "https://studio.youtube.com/",
    defaultRole: "publisher",
    badgeColor: "#ef4444",
    hint: "Multi-akun channel YouTube & Shorts gratis",
  },
  {
    id: "meta_suite",
    name: "Meta Business Suite (FB & IG)",
    shortName: "FB/IG",
    defaultUrl: "https://business.facebook.com/",
    defaultRole: "publisher",
    badgeColor: "#2563eb",
    hint: "Jadwal & posting Reels/FB/Instagram gratis",
  },
  {
    id: "tiktok_studio",
    name: "TikTok Studio",
    shortName: "TikTok",
    defaultUrl: "https://www.tiktok.com/tiktokstudio/upload",
    defaultRole: "publisher",
    badgeColor: "#ec4899",
    hint: "Upload video affiliate & konten TikTok multi-akun",
  },
  {
    id: "shopee_seller",
    name: "Shopee Seller & Video",
    shortName: "Shopee",
    defaultUrl: "https://seller.shopee.co.id/",
    defaultRole: "publisher",
    badgeColor: "#f97316",
    hint: "Listing produk Shopee & Shopee Video affiliate",
  },
  {
    id: "lynk_id",
    name: "Lynk.id (Produk Digital)",
    shortName: "Lynk",
    defaultUrl: "https://lynk.id/admin",
    defaultRole: "publisher",
    badgeColor: "#10b981",
    hint: "Jual produk digital & link bio gratis",
  },
  {
    id: "gumroad",
    name: "Gumroad",
    shortName: "Gumroad",
    defaultUrl: "https://app.gumroad.com/dashboard",
    defaultRole: "publisher",
    badgeColor: "#f43f5e",
    hint: "Jual ebook, template, preset & audio global",
  },
  {
    id: "beatstars",
    name: "BeatStars (Jual Lagu/Beat)",
    shortName: "BeatStars",
    defaultUrl: "https://studio.beatstars.com/",
    defaultRole: "publisher",
    badgeColor: "#dc2626",
    hint: "Listing lisensi lagu, beat & BGM",
  },
  {
    id: "soundon",
    name: "SoundOn (Distribusi Musik)",
    shortName: "SoundOn",
    defaultUrl: "https://www.soundon.global/",
    defaultRole: "publisher",
    badgeColor: "#14b8a6",
    hint: "Distribusi lagu ke TikTok/Spotify gratis",
  },
  {
    id: "custom",
    name: "Web / AI Custom Lainnya",
    shortName: "Custom",
    defaultUrl: "https://",
    defaultRole: "muse_text",
    badgeColor: "#64748b",
    hint: "Tambahkan URL web AI atau toko apa pun",
  },
];

export const TIMEZONE_PRESETS = [
  { id: "Asia/Jakarta", label: "Indonesia WIB (Asia/Jakarta)" },
  { id: "Asia/Makassar", label: "Indonesia WITA (Asia/Makassar)" },
  { id: "Asia/Singapore", label: "Singapura (Asia/Singapore)" },
  { id: "America/New_York", label: "USA East (America/New_York)" },
  { id: "America/Los_Angeles", label: "USA West (America/Los_Angeles)" },
  { id: "America/Toronto", label: "Canada (America/Toronto)" },
  { id: "Asia/Tokyo", label: "Jepang (Asia/Tokyo)" },
  { id: "Europe/London", label: "UK (Europe/London)" },
];

export function getPreset(id: PlatformPresetId): PlatformPreset {
  if (!id) {
    return {
      id: "",
      name: "Belum diatur",
      shortName: "Umum",
      defaultUrl: "",
      defaultRole: "",
      badgeColor: "#64748b",
      hint: "Atur platform nanti",
    };
  }
  return PLATFORM_PRESETS.find((p) => p.id === id) || PLATFORM_PRESETS[PLATFORM_PRESETS.length - 1];
}

export function roleLabel(role: AccountRole): string {
  if (!role) return "Belum diatur";
  if (role === "muse_video") return "Muse Video";
  if (role === "muse_text") return "Muse Teks";
  if (role === "google_pro") return "Google AI Pro";
  return "Kanal Posting/Toko";
}

export function poolLabel(pool: "google_pro" | "muse_text" | "muse_video"): string {
  if (pool === "google_pro") return "Google AI Pro (Vision/Riset/Desain)";
  if (pool === "muse_video") return "Muse Video (Render Video)";
  return "Muse Teks (Script/SEO/Listing)";
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function esc(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
