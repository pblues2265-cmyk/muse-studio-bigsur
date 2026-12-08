export type AccountRole = "" | "muse_video" | "muse_text" | "google_pro" | "publisher";

export type PlatformPresetId =
  | ""
  | "muse"
  | "gemini"
  | "youtube_studio"
  | "meta_suite"
  | "tiktok_studio"
  | "shopee_seller"
  | "lynk_id"
  | "gumroad"
  | "beatstars"
  | "soundon"
  | "custom";

export interface AccountItem {
  id: string;
  alias: string;
  platform: PlatformPresetId;
  url: string;
  role: AccountRole;
  proxy: string;
  timezone: string;
  notes: string;
  createdAt: number;
  lastUsedAt: number;
}

export interface MediaAttachment {
  kind: "image" | "video" | "file";
  url: string;
  name: string;
  localPath?: string;
}

export interface GroupMemberConfig {
  accountId: string;
  roleName: string;
  instruction: string;
}

export interface GroupMessage {
  id: string;
  senderType: "user" | "agent" | "system";
  accountId?: string;
  senderName: string;
  roleName?: string;
  content: string;
  attachments: MediaAttachment[];
  mentionedAccountIds: string[];
  status: "done" | "running" | "error";
  errorText?: string;
  createdAt: number;
}

export interface AgentGroup {
  id: string;
  name: string;
  description: string;
  members: GroupMemberConfig[];
  messages: GroupMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface StepVersion {
  version: number;
  promptSent: string;
  revisionNote?: string;
  outputText: string;
  media: MediaAttachment[];
  createdAt: number;
}

export interface StudioStep {
  id: string;
  title: string;
  pool: "google_pro" | "muse_text" | "muse_video";
  accountId: string | null;
  instruction: string;
  referenceFiles: MediaAttachment[];
  status: "idle" | "running" | "review" | "approved" | "error";
  errorText?: string;
  versions: StepVersion[];
  activeVersionIndex: number;
  editedOutputText: string;
}

export interface StudioJob {
  id: string;
  title: string;
  sourceType: "flow" | "affiliate" | "shopee_opt" | "listing" | "manual";
  brief: string;
  steps: StudioStep[];
  currentStepIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface CustomFlowStep {
  title: string;
  pool: "google_pro" | "muse_text" | "muse_video";
  instruction: string;
}

export interface BusinessFlow {
  id: string;
  name: string;
  inputLabel: string;
  targetNote: string;
  steps: CustomFlowStep[];
}

export interface AffiliateCampaign {
  id: string;
  product: string;
  platform: string;
  hookStyle: string;
  variations: number;
  notes: string;
  referenceFiles: MediaAttachment[];
  studioJobId: string | null;
  createdAt: number;
}

export interface ListingItem {
  id: string;
  category: "digital" | "music" | "shopee";
  title: string;
  marketplace: string;
  price: string;
  assetLink: string;
  seoDesc: string;
  assignedAccountId: string | null;
  status: "draft" | "review" | "ready" | "published";
}

export interface AutoPostItem {
  id: string;
  title: string;
  caption: string;
  hashtags: string;
  scheduleNote: string;
  mediaPath: string;
  targetAccountIds: string[];
  status: "queued" | "posted";
  createdAt: number;
}

export interface ProxyItem {
  id: string;
  label: string;
  url: string;
  timezone: string;
  lastTestedIp?: string;
  lastLatencyMs?: number;
}

export interface AppSettings {
  maxActiveWebViews: number;
  autoScrollOutput: boolean;
  defaultTimezone: string;
  responseTimeoutSec: number;
  soundEnabled: boolean;
  soundPreset: "glass" | "ping" | "chime" | "pop";
  soundVolume: number;
  desktopNotifyEnabled: boolean;
}

export interface AppState {
  version: number;
  accounts: AccountItem[];
  proxies: ProxyItem[];
  groups: AgentGroup[];
  studioJobs: StudioJob[];
  flows: BusinessFlow[];
  affiliates: AffiliateCampaign[];
  listings: ListingItem[];
  autoPosts: AutoPostItem[];
  settings: AppSettings;
}

export interface WebViewStatus {
  accountId: string | null;
  url: string;
  title: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  activeViewIds: string[];
}

export interface PromptRunResult {
  ok: boolean;
  text: string;
  media: MediaAttachment[];
  error?: string;
  needsLogin?: boolean;
}

export interface MuseApi {
  getState: () => Promise<AppState>;
  saveState: (next: AppState) => Promise<AppState>;
  showWebView: (
    accountId: string,
    bounds: { x: number; y: number; width: number; height: number }
  ) => Promise<{ ok: boolean; error?: string }>;
  setWebViewBounds: (bounds: { x: number; y: number; width: number; height: number }) => Promise<{ ok: boolean }>;
  hideWebView: () => Promise<{ ok: boolean }>;
  navWebView: (
    action: "back" | "forward" | "reload" | "home" | "goto" | "devtools",
    value?: string
  ) => Promise<{ ok: boolean }>;
  applyAccountConfig: (accountId: string) => Promise<{ ok: boolean }>;
  checkAccountIdentity: (
    accountId: string
  ) => Promise<{ ok: boolean; ip?: string; country?: string; browserTz?: string; proxy?: string; error?: string }>;
  testProxy: (proxyUrl: string) => Promise<{ ok: boolean; ip?: string; latencyMs?: number; error?: string }>;
  hibernateOthers: (keepAccountId?: string) => Promise<{ ok: boolean; closed: number }>;
  clearAccountData: (accountId: string) => Promise<{ ok: boolean }>;
  onWebViewStatus: (cb: (status: WebViewStatus) => void) => () => void;
  sendPromptToAccount: (
    accountId: string,
    promptText: string,
    referenceFilePaths: string[]
  ) => Promise<PromptRunResult>;
  captureLatestFromAccount: (accountId: string) => Promise<PromptRunResult>;
  pickFiles: (opts?: { title?: string; multiple?: boolean }) => Promise<MediaAttachment[]>;
  copyClipboard: (text: string) => Promise<{ ok: boolean }>;
  saveTextFile: (defaultName: string, content: string) => Promise<{ ok: boolean; filePath?: string }>;
  downloadMedia: (
    accountId: string,
    mediaUrl: string,
    suggestedName: string
  ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  isAndroid?: boolean;
  syncGetStatus: () => Promise<LanSyncStatus>;
  syncStartServer: () => Promise<{ ok: boolean; status?: LanSyncStatus; error?: string }>;
  syncStopServer: () => Promise<{ ok: boolean; status?: LanSyncStatus }>;
  syncExportFile: () => Promise<{ ok: boolean; filePath?: string; accounts?: number; cookies?: number; error?: string }>;
  syncImportFile: () => Promise<{ ok: boolean; state?: AppState; accounts?: number; cookies?: number; error?: string }>;
  syncPullLan: (
    hostPort: string,
    pin: string
  ) => Promise<{ ok: boolean; state?: AppState; accounts?: number; cookies?: number; error?: string }>;
  syncPushLan: (
    hostPort: string,
    pin: string
  ) => Promise<{ ok: boolean; accounts?: number; error?: string }>;
  onStateSynced?: (cb: (nextState: AppState) => void) => () => void;
  clashImportSub: (
    urlOrYaml: string,
    maxNodes?: number
  ) => Promise<{
    ok: boolean;
    nodes: Array<{ label: string; url: string; timezone: string; nodeType: string }>;
    error?: string;
    status?: ClashRuntimeStatus;
  }>;
  clashGetStatus: () => Promise<ClashRuntimeStatus>;
  clashStop: () => Promise<{ ok: boolean; status?: ClashRuntimeStatus }>;
}

export interface ClashRuntimeStatus {
  running: boolean;
  binaryAvailable: boolean;
  nodeCount: number;
  lastError: string;
}

export interface LanSyncStatus {
  running: boolean;
  port: number;
  pin: string;
  addresses: string[];
}

declare global {
  interface Window {
    museApi: MuseApi;
  }
}
