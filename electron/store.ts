import fs from "fs";
import path from "path";
import { app } from "electron";
import type { AppState, BusinessFlow } from "./types";

const DEFAULT_FLOWS: BusinessFlow[] = [
  {
    id: "flow-yt-content",
    name: "Konten YouTube & Shorts (Riset -> Script -> Video)",
    inputLabel: "Topik Video / Niche Channel",
    targetNote: "Auto-Post YouTube Studio (Gratis)",
    steps: [
      {
        title: "Riset Angle & Hook Viral",
        pool: "google_pro",
        instruction:
          "Riset 5 angle konten viral & 3 hook 3 detik pertama yang kuat untuk topik ini. Berikan poin padat & struktur alur cerita.",
      },
      {
        title: "Tulis Naskah Voiceover & Scene",
        pool: "muse_text",
        instruction:
          "Berdasarkan riset sebelumnya, tulis naskah lengkap voiceover bahasa Indonesia natural + breakdown scene visual + judul SEO & hashtag.",
      },
      {
        title: "Generate Video Visual",
        pool: "muse_video",
        instruction:
          "Buat video visual sinematik sesuai breakdown scene di atas. Fokus pada transisi rapi dan visual menarik untuk YouTube/Shorts.",
      },
    ],
  },
  {
    id: "flow-shopee-opt",
    name: "Optimasi Produk Baru Shopee (Screenshot Kompetitor)",
    inputLabel: "Catatan Produk + Lampirkan Screenshot Etalase Kompetitor",
    targetNote: "Shopee Seller Center (Gratis)",
    steps: [
      {
        title: "Bedah Screenshot & Konsep Desain Baru",
        pool: "google_pro",
        instruction:
          "Analisa screenshot etalase kompetitor yang dilampirkan. Buat konsep desain produk baru yang lebih unggul, palet warna, keunggulan unik, dan prompt mockup profesional.",
      },
      {
        title: "Buat Judul SEO, Deskripsi & Variasi Shopee",
        pool: "muse_text",
        instruction:
          "Buatkan 3 pilihan Judul SEO Shopee (maks 100 karakter), deskripsi persuasif lengkap dengan bullet manfaat, spesifikasi, FAQ, dan rekomendasi harga kompetitif.",
      },
      {
        title: "Generate Video Preview Produk",
        pool: "muse_video",
        instruction:
          "Buat video showcase produk singkat 10-15 detik yang bersih dan menarik untuk etalase Shopee Video.",
      },
    ],
  },
  {
    id: "flow-music-sales",
    name: "Produksi & Jual Lagu / Musik Digital",
    inputLabel: "Genre, Mood, Target Pembeli (Jingle/BGM/Beat)",
    targetNote: "BeatStars / SoundOn / Lynk.id",
    steps: [
      {
        title: "Konsep Lirik, Struktur & Metadata",
        pool: "google_pro",
        instruction:
          "Susun konsep lagu, struktur (Intro-Verse-Chorus-Outro), lirik/mood prompt, BPM, key, dan target lisensi komersial.",
      },
      {
        title: "Copywriting Listing & Deskripsi Lisensi",
        pool: "muse_text",
        instruction:
          "Buat judul komersial, deskripsi penjualan lisensi lagu untuk BeatStars/Lynk.id/Gumroad, tag pencarian, dan caption promosi.",
      },
      {
        title: "Video Visualizer Promosi",
        pool: "muse_video",
        instruction:
          "Buat video visualizer estetis 9:16 untuk promosi cuplikan lagu di TikTok/Reels/Shorts.",
      },
    ],
  },
  {
    id: "flow-digital-product",
    name: "Produk Digital (Ebook / Template / Preset)",
    inputLabel: "Ide Produk Digital & Target Pembeli",
    targetNote: "Lynk.id & Gumroad Gratis",
    steps: [
      {
        title: "Rancang Isi & Struktur Produk",
        pool: "google_pro",
        instruction:
          "Buat outline lengkap produk digital, daftar bonus, dan konsep cover mockup agar terlihat bernilai tinggi.",
      },
      {
        title: "Sales Page, Judul & Deskripsi Listing",
        pool: "muse_text",
        instruction:
          "Tulis headline, subheadline, bullet manfaat, CTA, dan deskripsi siap paste untuk Lynk.id & Gumroad.",
      },
    ],
  },
];

export function createDefaultState(): AppState {
  return {
    version: 1,
    accounts: [],
    proxies: [],
    groups: [],
    studioJobs: [],
    flows: DEFAULT_FLOWS,
    affiliates: [],
    listings: [],
    autoPosts: [],
    settings: {
      maxActiveWebViews: 2,
      autoScrollOutput: true,
      defaultTimezone: "Asia/Jakarta",
      responseTimeoutSec: 90,
      soundEnabled: true,
      soundPreset: "glass",
      soundVolume: 85,
      desktopNotifyEnabled: true,
    },
  };
}

export class StateStore {
  private filePath: string;
  private state: AppState;

  constructor() {
    const dir = app.getPath("userData");
    this.filePath = path.join(dir, "muse-studio-state.json");
    this.state = this.load();
  }

  private load(): AppState {
    const defaults = createDefaultState();
    try {
      if (!fs.existsSync(this.filePath)) {
        return defaults;
      }
      const raw = fs.readFileSync(this.filePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<AppState>;
      return {
        version: 1,
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        proxies: Array.isArray(parsed.proxies) ? parsed.proxies : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        studioJobs: Array.isArray(parsed.studioJobs) ? parsed.studioJobs : [],
        flows: Array.isArray(parsed.flows) && parsed.flows.length > 0 ? parsed.flows : defaults.flows,
        affiliates: Array.isArray(parsed.affiliates) ? parsed.affiliates : [],
        listings: Array.isArray(parsed.listings) ? parsed.listings : [],
        autoPosts: Array.isArray(parsed.autoPosts) ? parsed.autoPosts : [],
        settings: {
          ...defaults.settings,
          ...(parsed.settings || {}),
        },
      };
    } catch {
      return defaults;
    }
  }

  public get(): AppState {
    return this.state;
  }

  public set(next: AppState): AppState {
    this.state = next;
    this.save();
    return this.state;
  }

  public save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf-8");
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error("[MuseStudio] Failed to save state:", err);
    }
  }
}
