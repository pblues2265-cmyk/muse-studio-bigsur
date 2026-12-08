import { spawn, type ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { app } from "electron";

export interface ClashImportedNode {
  label: string;
  url: string;
  timezone: string;
  nodeType: string;
}

export interface ClashRuntimeStatus {
  running: boolean;
  binaryAvailable: boolean;
  nodeCount: number;
  lastError: string;
}

interface ParsedYamlProxy {
  name: string;
  nodeType: string;
  rawLines: string[]; // exact YAML lines starting with "  - ..."
}

function guessTimezoneFromName(name: string): string {
  const n = name.toUpperCase();
  if (/\bUS\b|🇺🇸|UNITED STATES|AMERICA|NEW YORK|LOS ANGELES|MIAMI|DALLAS|SEATTLE|CHICAGO|ASHBURN/.test(n)) {
    return "America/New_York";
  }
  if (/\bCA\b|🇨🇦|CANADA|TORONTO|MONTREAL|VANCOUVER/.test(n)) {
    return "America/Toronto";
  }
  if (/\bJP\b|🇯🇵|JAPAN|TOKYO|OSAKA/.test(n)) {
    return "Asia/Tokyo";
  }
  if (/\bSG\b|🇸🇬|SINGAPORE/.test(n)) {
    return "Asia/Singapore";
  }
  if (/\bUK\b|\bGB\b|🇬🇧|LONDON|BRITAIN|ENGLAND/.test(n)) {
    return "Europe/London";
  }
  if (/\bID\b|🇮🇩|INDONESIA|JAKARTA/.test(n)) {
    return "Asia/Jakarta";
  }
  return "America/New_York";
}

function extractNameFromBlock(blockText: string, idx: number): { name: string; nodeType: string } {
  const nameMatch = blockText.match(/(?:^|[\s,{])name\s*:\s*(?:"([^"]+)"|'([^']+)'|([^,}\r\n]+))/i);
  const typeMatch = blockText.match(/(?:^|[\s,{])type\s*:\s*(?:"([^"]+)"|'([^']+)'|([^,}\r\n]+))/i);
  const rawName = (nameMatch?.[1] || nameMatch?.[2] || nameMatch?.[3] || `Node-${idx + 1}`).trim();
  const rawType = (typeMatch?.[1] || typeMatch?.[2] || typeMatch?.[3] || "proxy").trim().toLowerCase();
  return { name: rawName, nodeType: rawType };
}

/**
 * Extracts proxy entries from a Clash YAML document, supporting both inline `{ ... }`
 * and multi-line YAML list items under `proxies:`.
 */
function parseClashProxiesYaml(yamlText: string, maxNodes: number): ParsedYamlProxy[] {
  const lines = yamlText.replace(/\r\n/g, "\n").split("\n");
  let inProxies = false;
  let currentBlock: string[] = [];
  const rawBlocks: string[][] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inProxies) {
      if (/^proxies\s*:\s*$/.test(line.trim())) {
        inProxies = true;
      }
      continue;
    }

    // Stop when hitting another top-level YAML key (no leading spaces)
    if (/^[a-zA-Z0-9_-]+\s*:/.test(line)) {
      break;
    }

    if (/^\s*-\s+/.test(line)) {
      if (currentBlock.length > 0) {
        rawBlocks.push(currentBlock);
      }
      currentBlock = [line];
    } else if (currentBlock.length > 0 && (line.trim() === "" || /^\s+/.test(line))) {
      if (line.trim() !== "") currentBlock.push(line);
    }
  }
  if (currentBlock.length > 0) {
    rawBlocks.push(currentBlock);
  }

  const parsed: ParsedYamlProxy[] = [];
  const usedNames = new Set<string>();

  for (let i = 0; i < rawBlocks.length && parsed.length < maxNodes; i++) {
    const block = rawBlocks[i];
    const joined = block.join("\n");
    const { name, nodeType } = extractNameFromBlock(joined, i);
    // Make sure node name is unique so mihomo never rejects duplicate names
    let uniqueName = name.replace(/["'\r\n]/g, "").trim() || `Node-${i + 1}`;
    if (usedNames.has(uniqueName)) {
      uniqueName = `${uniqueName}_${i + 1}`;
    }
    usedNames.add(uniqueName);

    // Replace the name field cleanly in the first matching line so uniqueName matches listeners
    const normalizedLines = block.map((l) => {
      if (/(?:^|[\s,{])name\s*:/i.test(l)) {
        return l.replace(
          /((?:^|[\s,{])name\s*:\s*)(?:"[^"]*"|'[^']*'|[^,}\r\n]+)/i,
          `$1${JSON.stringify(uniqueName)}`
        );
      }
      return l;
    });

    parsed.push({
      name: uniqueName,
      nodeType,
      rawLines: normalizedLines,
    });
  }

  return parsed;
}

export class ClashManager {
  private proc: ChildProcess | null = null;
  private configPath: string;
  private nodeCount = 0;
  private lastError = "";

  constructor() {
    this.configPath = path.join(app.getPath("userData"), "clash-runtime.yaml");
  }

  private findBinaryPath(): string | null {
    const candidates = [
      path.join(process.resourcesPath || "", "bin", "mihomo"),
      path.join(app.getAppPath(), "build", "bin", "mihomo"),
      path.join(app.getPath("userData"), "bin", "mihomo"),
    ];
    for (const p of candidates) {
      if (p && fs.existsSync(p)) {
        try {
          fs.chmodSync(p, 0o755);
        } catch {
          // ignore
        }
        return p;
      }
    }
    return null;
  }

  public getStatus(): ClashRuntimeStatus {
    return {
      running: this.proc !== null && !this.proc.killed,
      binaryAvailable: this.findBinaryPath() !== null,
      nodeCount: this.nodeCount,
      lastError: this.lastError,
    };
  }

  public autoStartIfConfigured(): void {
    if (fs.existsSync(this.configPath) && this.findBinaryPath()) {
      this.startFromConfigFile().catch(() => {});
    }
  }

  public stop(): void {
    if (this.proc) {
      try {
        this.proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }

  private async startFromConfigFile(): Promise<boolean> {
    const bin = this.findBinaryPath();
    if (!bin) {
      this.lastError = "Mesin Clash (mihomo) tidak ditemukan di paket aplikasi.";
      return false;
    }
    this.stop();
    this.lastError = "";

    return new Promise((resolve) => {
      try {
        const child = spawn(bin, ["-f", this.configPath], {
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        });
        this.proc = child;
        let stderrBuf = "";
        child.stderr?.on("data", (d: Buffer) => {
          stderrBuf += d.toString("utf-8").slice(-600);
        });
        child.on("exit", (code) => {
          if (this.proc === child) {
            this.proc = null;
            if (code && code !== 0) {
              this.lastError = stderrBuf.trim() || `mihomo berhenti (kode ${code})`;
            }
          }
        });
        setTimeout(() => {
          resolve(this.proc !== null && !this.proc.killed);
        }, 700);
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        resolve(false);
      }
    });
  }

  public async importSubscription(
    urlOrYaml: string,
    maxNodesRaw = 15
  ): Promise<{ ok: boolean; nodes: ClashImportedNode[]; error?: string; status: ClashRuntimeStatus }> {
    const input = (urlOrYaml || "").trim();
    if (!input) {
      return { ok: false, nodes: [], error: "Masukkan URL clash.yaml atau tempel isi YAML.", status: this.getStatus() };
    }

    let yamlText = input;
    if (/^https?:\/\//i.test(input)) {
      try {
        const resp = await fetch(input, {
          headers: { "User-Agent": "ClashMeta/1.19.34" },
        });
        if (!resp.ok) {
          return { ok: false, nodes: [], error: `Gagal download subscription (HTTP ${resp.status})`, status: this.getStatus() };
        }
        yamlText = await resp.text();
      } catch (err) {
        return {
          ok: false,
          nodes: [],
          error: `Gagal mengunduh URL Clash: ${err instanceof Error ? err.message : String(err)}`,
          status: this.getStatus(),
        };
      }
    }

    const maxNodes = Math.max(1, Math.min(35, Number(maxNodesRaw) || 15));
    const parsed = parseClashProxiesYaml(yamlText, maxNodes);
    if (parsed.length === 0) {
      return {
        ok: false,
        nodes: [],
        error: "Tidak ditemukan daftar 'proxies:' yang valid di dalam file Clash YAML tersebut.",
        status: this.getStatus(),
      };
    }

    const basePort = 17891;
    const listenerBlocks: string[] = [
      `  - name: "muse-auto-fastest"`,
      `    type: mixed`,
      `    port: 17890`,
      `    listen: 127.0.0.1`,
      `    proxy: "MUSE-AUTO"`,
    ];

    const importedNodes: ClashImportedNode[] = [
      {
        label: `⚡ Clash Auto-Tercepat (${parsed.length} node)`,
        url: "http://127.0.0.1:17890",
        timezone: guessTimezoneFromName(parsed[0].name),
        nodeType: "auto",
      },
    ];

    const proxyNamesYaml: string[] = [];
    const proxiesYamlLines: string[] = [];

    parsed.forEach((node, idx) => {
      const port = basePort + idx;
      proxyNamesYaml.push(`      - ${JSON.stringify(node.name)}`);
      node.rawLines.forEach((l) => proxiesYamlLines.push(l));

      listenerBlocks.push(
        `  - name: "muse-node-${idx + 1}"`,
        `    type: mixed`,
        `    port: ${port}`,
        `    listen: 127.0.0.1`,
        `    proxy: ${JSON.stringify(node.name)}`
      );

      importedNodes.push({
        label: `[Clash] ${node.name}`,
        url: `http://127.0.0.1:${port}`,
        timezone: guessTimezoneFromName(node.name),
        nodeType: node.nodeType,
      });
    });

    const runtimeYaml = [
      "mode: rule",
      "allow-lan: false",
      "log-level: warning",
      "ipv6: false",
      "listeners:",
      ...listenerBlocks,
      "proxies:",
      ...proxiesYamlLines,
      "proxy-groups:",
      '  - name: "MUSE-AUTO"',
      "    type: url-test",
      '    url: "https://www.gstatic.com/generate_204"',
      "    interval: 300",
      "    proxies:",
      ...proxyNamesYaml,
      "rules:",
      '  - MATCH,MUSE-AUTO',
      "",
    ].join("\n");

    fs.writeFileSync(this.configPath, runtimeYaml, "utf-8");
    this.nodeCount = parsed.length;

    const started = await this.startFromConfigFile();
    if (!started) {
      return {
        ok: false,
        nodes: importedNodes,
        error: this.lastError || "Config Clash berhasil dibuat, namun mesin mihomo gagal dijalankan.",
        status: this.getStatus(),
      };
    }

    return {
      ok: true,
      nodes: importedNodes,
      status: this.getStatus(),
    };
  }
}
