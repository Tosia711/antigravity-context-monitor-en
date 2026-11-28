#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { buildSnapshot, saveConfig } from "../lib/core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.dirname(__dirname);
const APP_HTML_PATH = path.join(PLUGIN_ROOT, "ui", "dist", "app.html");
const APP_URI = "ui://context-monitor/app.html";
const PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "open_context_monitor",
    title: "Context Monitor",
    description: "Open the real-time Context Monitor dashboard in the side pane.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Max recent conversations to show (default 15)." },
      },
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Context Monitor" },
          { type: "global", title: "Context Monitor" },
        ],
      },
    },
  },
  {
    name: "get_context_snapshot",
    title: "Get Context Snapshot",
    description: "Returns live context token usage across recent conversations.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer" } },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "save_context_config",
    title: "Save Context Config",
    description: "Updates warning thresholds, hook display mode, or model token limits.",
    inputSchema: {
      type: "object",
      properties: {
        display_mode: { type: "string" },
        warn_percent: { type: "integer" },
        critical_percent: { type: "integer" },
        gemini_limit: { type: "integer" },
        claude_limit: { type: "integer" },
      },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
];

const RESOURCES = [
  {
    uri: APP_URI,
    name: "Context Monitor UI",
    description: "Real-time context window usage monitor for Antigravity.",
    mimeType: "text/html;profile=mcp-app",
    _meta: { ui: { prefersBorder: false } },
  },
];

function handleRequest(msg) {
  const id = msg.id;
  const method = msg.method || "";
  const params = msg.params || {};

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params.protocolVersion || PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: { name: "context-monitor", version: "1.0.0" },
      },
    };
  }

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (method === "resources/list") {
    return { jsonrpc: "2.0", id, result: { resources: RESOURCES } };
  }

  if (method === "resources/read") {
    if (params.uri !== APP_URI) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown resource URI: ${params.uri}` },
      };
    }
    let html;
    try {
      html = fs.readFileSync(APP_HTML_PATH, "utf-8");
    } catch (err) {
      html = `<!doctype html><html><body><h3>UI not built</h3><pre>${String(err)}</pre></body></html>`;
    }
    return {
      jsonrpc: "2.0",
      id,
      result: {
        contents: [
          {
            uri: APP_URI,
            mimeType: "text/html;profile=mcp-app",
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      },
    };
  }

  if (method === "tools/call") {
    const name = params.name || "";
    const args = params.arguments || {};

    if (name === "open_context_monitor" || name === "get_context_snapshot") {
      const snap = buildSnapshot(Number(args.limit || 15));
      const top = snap.sessions[0];
      const summary = top
        ? `Context Monitor opened. Active session ${top.shortId}: ${top.contextTokens.toLocaleString()} / ${top.limitTokens.toLocaleString()} tokens (${top.percent}%).`
        : "Context Monitor opened. No active sessions found yet.";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: summary }],
          structuredContent: snap,
        },
      };
    }

    if (name === "save_context_config") {
      saveConfig(args);
      const snap = buildSnapshot(15);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: "Configuration saved." }],
          structuredContent: snap,
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${name}` },
    };
  }

  if (id === undefined || id === null) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  const resp = handleRequest(msg);
  if (resp !== null) {
    process.stdout.write(JSON.stringify(resp) + "\n");
  }
});
