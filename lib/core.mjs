import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_CONFIG = {
  display_mode: "always", // "always" | "warn_only"
  warn_percent: 70,
  critical_percent: 85,
  default_limit: 200000,
  model_limits: {
    "gemini-": 1000000,
    "claude-": 200000,
    "gpt-5": 400000,
    "gpt-4": 128000,
    "o1": 200000,
    "o3": 200000,
    "o4": 200000,
  },
};

export function getDataDir() {
  return (
    process.env.PLUGIN_DATA ||
    path.join(os.homedir(), ".gemini", "config", "context-monitor-data")
  );
}

export function getConfigPath() {
  return path.join(getDataDir(), "config.json");
}

export function loadConfig() {
  const cfg = structuredClone(DEFAULT_CONFIG);
  const p = getConfigPath();
  if (fs.existsSync(p)) {
    try {
      const userCfg = JSON.parse(fs.readFileSync(p, "utf-8"));
      for (const [k, v] of Object.entries(userCfg)) {
        if (k === "model_limits" && v && typeof v === "object") {
          Object.assign(cfg.model_limits, v);
        } else {
          cfg[k] = v;
        }
      }
    } catch {
      // ignore malformed config
    }
  }
  return cfg;
}

export function saveConfig(updates = {}) {
  const cfg = loadConfig();
  if (updates.display_mode === "always" || updates.display_mode === "warn_only") {
    cfg.display_mode = updates.display_mode;
  }
  if (updates.warn_percent !== undefined) {
    cfg.warn_percent = Math.max(10, Math.min(95, Math.round(Number(updates.warn_percent))));
  }
  if (updates.critical_percent !== undefined) {
    cfg.critical_percent = Math.max(15, Math.min(99, Math.round(Number(updates.critical_percent))));
  }
  if (updates.gemini_limit !== undefined) {
    cfg.model_limits["gemini-"] = Math.max(10000, Math.round(Number(updates.gemini_limit)));
  }
  if (updates.claude_limit !== undefined) {
    cfg.model_limits["claude-"] = Math.max(10000, Math.round(Number(updates.claude_limit)));
  }
  const p = getConfigPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), "utf-8");
  return cfg;
}

export function getModelLimit(modelName, cfg) {
  const name = String(modelName || "").toLowerCase();
  const limits = cfg.model_limits || {};
  for (const [k, v] of Object.entries(limits)) {
    if (name === k.toLowerCase()) return Number(v);
  }
  const sorted = Object.entries(limits).sort((a, b) => b[0].length - a[0].length);
  for (const [k, v] of sorted) {
    if (name.includes(k.toLowerCase())) return Number(v);
  }
  return Number(cfg.default_limit || 200000);
}

export function formatTokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function progressBar(pct, width = 12) {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

export function statusLevel(pct, cfg) {
  const crit = Number(cfg.critical_percent ?? 85);
  const warn = Number(cfg.warn_percent ?? 70);
  if (pct >= crit) return { level: "critical", icon: "🔴" };
  if (pct >= warn) return { level: "warn", icon: "🟡" };
  return { level: "ok", icon: "🟢" };
}

export function parseTranscript(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return null;
  let lastUsage = null;
  let plannerCalls = 0;
  let userTurns = 0;
  let firstUserMsg = "";

  try {
    const text = fs.readFileSync(transcriptPath, "utf-8");
    const lines = text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      const stype = obj.type || "";
      if (stype === "USER_INPUT" && obj.source === "USER_EXPLICIT") {
        userTurns += 1;
        if (!firstUserMsg) {
          let raw = String(obj.content || "");
          const s = raw.indexOf("<USER_REQUEST>");
          const e = raw.indexOf("</USER_REQUEST>");
          if (s !== -1 && e !== -1) {
            raw = raw.slice(s + "<USER_REQUEST>".length, e);
          }
          firstUserMsg = raw.trim().replace(/\s+/g, " ").slice(0, 80);
        }
      }
      if (
        stype === "PLANNER_RESPONSE" ||
        (obj.input_tokens !== undefined && obj.input_tokens !== null)
      ) {
        const inTok = Number(obj.input_tokens || 0);
        const cacheTok = Number(obj.cache_read_tokens || 0);
        const outTok = Number(obj.output_tokens || 0);
        if (inTok + cacheTok > 0) {
          plannerCalls += 1;
          lastUsage = {
            model: obj.model || "unknown",
            inputTokens: inTok,
            cacheReadTokens: cacheTok,
            outputTokens: outTok,
            contextTokens: inTok + cacheTok + outTok,
            createdAt: obj.created_at || "",
          };
        }
      }
    }
  } catch {
    return null;
  }

  if (!lastUsage) return null;
  lastUsage.plannerCalls = plannerCalls;
  lastUsage.userTurns = userTurns;
  lastUsage.preview = firstUserMsg || "(无标题会话)";
  return lastUsage;
}

export function findTranscriptFiles(limitCount = 15) {
  const geminiRoot = path.join(os.homedir(), ".gemini");
  const products = ["antigravity", "antigravity-cli", "antigravity-ide"];
  const found = [];

  for (const prod of products) {
    const brainDir = path.join(geminiRoot, prod, "brain");
    if (!fs.existsSync(brainDir)) continue;
    let entries;
    try {
      entries = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const tp = path.join(brainDir, ent.name, ".system_generated", "logs", "transcript.jsonl");
      if (fs.existsSync(tp)) {
        try {
          const stat = fs.statSync(tp);
          found.push({ convId: ent.name, path: tp, mtimeMs: stat.mtimeMs });
        } catch {
          // ignore
        }
      }
    }
  }

  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, limitCount);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function fmtTime(ms) {
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function buildSnapshot(limitCount = 15) {
  const cfg = loadConfig();
  const files = findTranscriptFiles(limitCount);
  const sessions = [];

  for (const item of files) {
    const usage = parseTranscript(item.path);
    if (!usage) continue;
    const limit = getModelLimit(usage.model, cfg);
    const ctx = usage.contextTokens;
    const pct = limit > 0 ? Math.round((ctx / limit) * 10000) / 100 : 0;
    const { level } = statusLevel(pct, cfg);
    sessions.push({
      conversationId: item.convId,
      shortId: item.convId.slice(0, 8),
      model: usage.model,
      contextTokens: ctx,
      limitTokens: limit,
      remainingTokens: Math.max(0, limit - ctx),
      percent: pct,
      level,
      inputTokens: usage.inputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      outputTokens: usage.outputTokens,
      userTurns: usage.userTurns,
      plannerCalls: usage.plannerCalls,
      preview: usage.preview,
      updatedAt: fmtTime(item.mtimeMs),
      updatedTs: Math.round(item.mtimeMs),
    });
  }

  const now = new Date();
  return {
    updatedAt: `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
    config: cfg,
    sessions,
  };
}
