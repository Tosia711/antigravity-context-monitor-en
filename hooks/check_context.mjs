#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildSnapshot,
  formatTokens,
  getModelLimit,
  loadConfig,
  parseTranscript,
  progressBar,
  statusLevel,
} from "../lib/core.mjs";

const STATE_DIR = path.join(os.tmpdir(), "agy-context-monitor-en");

function loadState(convId) {
  if (!convId) return {};
  const p = path.join(STATE_DIR, `${convId}.json`);
  if (fs.existsSync(p)) {
    try {
      return JSON.parse(fs.readFileSync(p, "utf-8"));
    } catch {
      return {};
    }
  }
  return {};
}

function saveState(convId, state) {
  if (!convId) return;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(path.join(STATE_DIR, `${convId}.json`), JSON.stringify(state), "utf-8");
  } catch {
    // ignore
  }
}

function runCli(args) {
  const cfg = loadConfig();
  if (args[0] === "--current" && args[1]) {
    const usage = parseTranscript(args[1]);
    if (!usage) {
      console.log("No model invocation records found yet (fresh conversation).");
      return;
    }
    const limit = getModelLimit(usage.model, cfg);
    const ctx = usage.contextTokens;
    const pct = limit > 0 ? (ctx / limit) * 100 : 0;
    const { level, icon } = statusLevel(pct, cfg);
    const rem = Math.max(0, limit - ctx);
    console.log(`Status: ${icon} ${level.toUpperCase()}`);
    console.log(`Model: ${usage.model}`);
    console.log(`Context: ${ctx.toLocaleString()} / ${limit.toLocaleString()} tokens (${pct.toFixed(1)}%) [${progressBar(pct, 16)}]`);
    console.log(`Remaining: ${rem.toLocaleString()} tokens (${formatTokens(rem)})`);
    console.log(`Last call breakdown: input=${usage.inputTokens.toLocaleString()}, cache_read=${usage.cacheReadTokens.toLocaleString()}, output=${usage.outputTokens.toLocaleString()}`);
    console.log(`User turns: ${usage.userTurns} | Model calls: ${usage.plannerCalls}`);
    return;
  }

  if (args[0] === "--list-all") {
    const limIdx = args.indexOf("--limit");
    const limit = limIdx !== -1 && args[limIdx + 1] ? Number(args[limIdx + 1]) : 15;
    const snap = buildSnapshot(limit);
    if (!snap.sessions.length) {
      console.log("No conversation transcripts found.");
      return;
    }
    console.log("| Status | Session | Context Usage | % | Bar | Model | Last Active | Preview |");
    console.log("| :--- | :--- | ---: | ---: | :--- | :--- | :--- | :--- |");
    for (const s of snap.sessions) {
      const icon = s.level === "critical" ? "🔴" : s.level === "warn" ? "🟡" : "🟢";
      const preview = s.preview.replace(/\|/g, "\\|").slice(0, 36);
      console.log(
        `| ${icon} | \`${s.shortId}\` | ${formatTokens(s.contextTokens)} / ${formatTokens(s.limitTokens)} | ${s.percent.toFixed(1)}% | \`${progressBar(s.percent, 8)}\` | \`${s.model}\` | ${s.updatedAt} | ${preview} |`
      );
    }
    return;
  }
}

async function runHook() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  if (!raw.trim()) {
    console.log("{}");
    return;
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    console.log("{}");
    return;
  }

  const transcriptPath = payload.transcriptPath || "";
  const convId = payload.conversationId || "";
  const invocationNum = Number(payload.invocationNum || 1);
  const fallbackModel = payload.modelName || "";

  const usage = parseTranscript(transcriptPath);
  if (!usage) {
    console.log("{}");
    return;
  }

  const cfg = loadConfig();
  const model = usage.model || fallbackModel || "unknown";
  const limit = getModelLimit(model, cfg);
  const ctx = usage.contextTokens;
  const pct = limit > 0 ? (ctx / limit) * 100 : 0;
  const { level, icon } = statusLevel(pct, cfg);

  const state = loadState(convId);
  const rank = { ok: 0, warn: 1, critical: 2 };
  const crossedUp = rank[level] > (rank[state.last_level] ?? 0);

  let shouldShow = false;
  if (invocationNum <= 1) {
    shouldShow = cfg.display_mode === "always" || level !== "ok";
  } else if (crossedUp) {
    shouldShow = true;
  }

  saveState(convId, { last_level: level, last_tokens: ctx });

  if (!shouldShow) {
    console.log("{}");
    return;
  }

  const bar = progressBar(pct);
  const baseLine = `${icon} **Context Usage**: \`${bar}\` **${pct.toFixed(1)}%** (${formatTokens(ctx)} / ${formatTokens(limit)} tokens · model \`${model}\`)`;

  let md = baseLine;
  if (level === "critical") {
    md = `> [!CAUTION]\n> ${baseLine}\n> Context window is near its limit! Summarize progress now (or click **Summarize & Handoff** in the **Context Monitor** side pane) and start a new conversation, or run \`/compact\`.`;
  } else if (level === "warn") {
    md = `> [!WARNING]\n> ${baseLine}\n> Context usage exceeded ${cfg.warn_percent}%. Consider summarizing at a good checkpoint before starting a fresh conversation (or run \`/compact\`).`;
  }

  console.log(
    JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: { user_markdown: md },
          },
        },
      ],
    })
  );
}

const args = process.argv.slice(2);
if (args.length > 0) {
  runCli(args);
} else {
  await runHook();
}
