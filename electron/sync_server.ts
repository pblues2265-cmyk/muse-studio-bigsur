import http from "http";
import os from "os";
import { session } from "electron";
import type { AppState } from "./types";

export interface SyncCookieRecord {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expirationDate?: number;
  url: string;
}

export interface FullSyncBundle {
  bundleVersion: 1;
  exportedAt: number;
  sourceDevice: "mac" | "android";
  state: AppState;
  accountCookies: Record<string, SyncCookieRecord[]>;
}

export interface LanSyncStatus {
  running: boolean;
  port: number;
  pin: string;
  addresses: string[];
}

function getLocalLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips.length > 0 ? ips : ["127.0.0.1"];
}

export async function exportFullSyncBundle(state: AppState): Promise<FullSyncBundle> {
  const accountCookies: Record<string, SyncCookieRecord[]> = {};

  for (const acc of state.accounts) {
    try {
      const ses = session.fromPartition(`persist:acct-${acc.id}`);
      const cookies = await ses.cookies.get({});
      accountCookies[acc.id] = cookies
        .filter((c) => c.name && c.domain)
        .map((c) => {
          const cleanDomain = (c.domain || "").replace(/^\./, "");
          const scheme = c.secure ? "https" : "http";
          const pathStr = c.path || "/";
          return {
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: pathStr,
            secure: Boolean(c.secure),
            httpOnly: Boolean(c.httpOnly),
            expirationDate: c.expirationDate,
            url: `${scheme}://${cleanDomain}${pathStr}`,
          };
        });
    } catch {
      accountCookies[acc.id] = [];
    }
  }

  return {
    bundleVersion: 1,
    exportedAt: Date.now(),
    sourceDevice: "mac",
    state,
    accountCookies,
  };
}

export async function restoreCookiesFromBundle(bundle: FullSyncBundle): Promise<number> {
  let restored = 0;
  const map = bundle.accountCookies || {};
  for (const accountId of Object.keys(map)) {
    const list = map[accountId] || [];
    if (list.length === 0) continue;
    try {
      const ses = session.fromPartition(`persist:acct-${accountId}`);
      for (const c of list) {
        try {
          await ses.cookies.set({
            url: c.url,
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: c.path || "/",
            secure: Boolean(c.secure),
            httpOnly: Boolean(c.httpOnly),
            expirationDate: c.expirationDate,
          });
          restored++;
        } catch {
          // skip individual invalid/expired cookie
        }
      }
      await ses.cookies.flushStore();
    } catch {
      // ignore partition error
    }
  }
  return restored;
}

export class LanSyncServer {
  private server: http.Server | null = null;
  private port = 48912;
  private pin = "";

  public getStatus(): LanSyncStatus {
    return {
      running: this.server !== null,
      port: this.port,
      pin: this.pin,
      addresses: getLocalLanIps(),
    };
  }

  public async start(
    getState: () => AppState,
    onImportBundle: (bundle: FullSyncBundle) => Promise<void>
  ): Promise<LanSyncStatus> {
    if (this.server) return this.getStatus();
    this.pin = String(Math.floor(100000 + Math.random() * 900000));

    return new Promise((resolve, reject) => {
      const srv = http.createServer(async (req, res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Sync-Pin");

        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlObj = new URL(req.url || "/", `http://127.0.0.1:${this.port}`);
        const reqPin = (req.headers["x-sync-pin"] as string) || urlObj.searchParams.get("pin") || "";

        if (urlObj.pathname === "/api/ping") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, app: "Muse Studio Mac" }));
          return;
        }

        if (reqPin !== this.pin) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "PIN Sinkronisasi salah." }));
          return;
        }

        if (urlObj.pathname === "/api/sync" && req.method === "GET") {
          try {
            const bundle = await exportFullSyncBundle(getState());
            const body = JSON.stringify(bundle);
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(body);
          } catch (err) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
          return;
        }

        if (urlObj.pathname === "/api/sync" && req.method === "POST") {
          const chunks: Buffer[] = [];
          req.on("data", (chunk: Buffer) => chunks.push(chunk));
          req.on("end", async () => {
            try {
              const raw = Buffer.concat(chunks).toString("utf-8");
              const bundle = JSON.parse(raw) as FullSyncBundle;
              if (!bundle || !bundle.state) {
                res.writeHead(400, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ ok: false, error: "Format bundle tidak valid." }));
                return;
              }
              await onImportBundle(bundle);
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: true }));
            } catch (err) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Endpoint tidak ditemukan" }));
      });

      srv.on("error", (err) => {
        reject(err);
      });

      srv.listen(this.port, "0.0.0.0", () => {
        this.server = srv;
        resolve(this.getStatus());
      });
    });
  }

  public stop(): LanSyncStatus {
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // ignore
      }
      this.server = null;
    }
    return this.getStatus();
  }
}
