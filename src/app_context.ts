import type {
  AccountItem,
  AppState,
  MediaAttachment,
  StudioJob,
  StudioStep,
  WebViewStatus,
} from "./types";
import { uid } from "./presets";

export type MainTab = "accounts" | "groups" | "studio" | "hub" | "autopost" | "proxy" | "settings";
export type HubSubTab = "flows" | "affiliate" | "listing";

export interface AppRuntime {
  state: AppState;
  activeTab: MainTab;
  hubSubTab: HubSubTab;
  selectedAccountId: string | null;
  selectedGroupId: string | null;
  selectedJobId: string | null;
  webStatus: WebViewStatus;
  toastText: string;
  toastTimer: number | null;
  modal:
    | null
    | { kind: "account"; editId?: string }
    | { kind: "group"; editId?: string }
    | { kind: "flow"; editId?: string }
    | { kind: "run-flow"; flowId: string };
  render: () => void;
  persist: () => Promise<void>;
  toast: (msg: string) => void;
  openAccountWeb: (accountId: string) => void;
  openStudioJob: (jobId: string) => void;
  syncWebViewVisibility: () => void;
}

export function pickPoolAccounts(
  accounts: AccountItem[],
  pool: "google_pro" | "muse_text" | "muse_video"
): AccountItem[] {
  const exact = accounts.filter((a) => a.role === pool);
  if (exact.length > 0) return exact;
  // Fallback to any AI account (non-publisher)
  const ai = accounts.filter((a) => a.role !== "publisher");
  return ai.length > 0 ? ai : accounts;
}

export function createStudioJobFromSteps(
  state: AppState,
  opts: {
    title: string;
    sourceType: StudioJob["sourceType"];
    brief: string;
    initialFiles?: MediaAttachment[];
    steps: Array<{
      title: string;
      pool: "google_pro" | "muse_text" | "muse_video";
      instruction: string;
      accountId?: string | null;
    }>;
  }
): StudioJob {
  const usedCounts = new Map<string, number>();
  const builtSteps: StudioStep[] = opts.steps.map((s, idx) => {
    let chosenId = s.accountId || null;
    if (!chosenId) {
      const poolAccs = pickPoolAccounts(state.accounts, s.pool);
      if (poolAccs.length > 0) {
        // Round-robin pick least used in this job
        poolAccs.sort((a, b) => (usedCounts.get(a.id) || 0) - (usedCounts.get(b.id) || 0));
        chosenId = poolAccs[0].id;
        usedCounts.set(chosenId, (usedCounts.get(chosenId) || 0) + 1);
      }
    }
    return {
      id: uid("step"),
      title: s.title,
      pool: s.pool,
      accountId: chosenId,
      instruction: s.instruction,
      referenceFiles: idx === 0 && opts.initialFiles ? [...opts.initialFiles] : [],
      status: "idle",
      versions: [],
      activeVersionIndex: 0,
      editedOutputText: "",
    };
  });

  const now = Date.now();
  return {
    id: uid("job"),
    title: opts.title,
    sourceType: opts.sourceType,
    brief: opts.brief,
    steps: builtSteps,
    currentStepIndex: 0,
    createdAt: now,
    updatedAt: now,
  };
}
