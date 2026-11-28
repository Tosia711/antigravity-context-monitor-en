import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

interface SessionInfo {
  conversationId: string;
  shortId: string;
  model: string;
  contextTokens: number;
  limitTokens: number;
  remainingTokens: number;
  percent: number;
  level: "ok" | "warn" | "critical";
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  userTurns: number;
  plannerCalls: number;
  preview: string;
  updatedAt: string;
  updatedTs: number;
}

interface ConfigInfo {
  display_mode: "always" | "warn_only";
  warn_percent: number;
  critical_percent: number;
  default_limit: number;
  model_limits: Record<string, number>;
}

interface Snapshot {
  updatedAt: string;
  config: ConfigInfo;
  sessions: SessionInfo[];
}

const app = new App({ name: "Context Monitor", version: "1.0.0" }, {});

let latestSnapshot: Snapshot | null = null;
let selectedConvId: string | null = null;
let autoFollow = true;
let showSettings = false;
let inFlight = false;
let canSendMessage = false;
let toastMsg = "";
let toastTimer: number | null = null;

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg: string): void {
  toastMsg = msg;
  render();
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = "";
    render();
  }, 2400);
}

function getActiveSession(): SessionInfo | null {
  if (!latestSnapshot || !latestSnapshot.sessions.length) return null;
  if (autoFollow || !selectedConvId) {
    return latestSnapshot.sessions[0];
  }
  return (
    latestSnapshot.sessions.find((s) => s.conversationId === selectedConvId) ||
    latestSnapshot.sessions[0]
  );
}

function levelColor(level: "ok" | "warn" | "critical"): string {
  if (level === "critical") return "var(--color-text-danger, #ef4444)";
  if (level === "warn") return "var(--color-text-warning, #f59e0b)";
  return "var(--color-text-success, #22c55e)";
}

function levelLabel(level: "ok" | "warn" | "critical"): string {
  if (level === "critical") return "Near Limit · Summarize Now";
  if (level === "warn") return "High Usage · Plan Handoff";
  return "Healthy";
}

function render(): void {
  const root = document.getElementById("root");
  if (!root) return;

  if (!latestSnapshot) {
    root.innerHTML = `<div class="empty">Connecting and loading live context usage…</div>`;
    return;
  }

  const active = getActiveSession();
  const cfg = latestSnapshot.config;
  const geminiLimit = cfg.model_limits?.["gemini-"] ?? 1000000;

  let heroHtml = `<div class="empty">No recorded sessions found yet</div>`;
  if (active) {
    const pct = Math.min(100, Math.max(0, active.percent));
    const color = levelColor(active.level);
    const r = 42;
    const circ = 2 * Math.PI * r;
    const dash = circ * (1 - pct / 100);

    heroHtml = `
      <div class="card hero level-${active.level}">
        <div class="hero-top">
          <div class="ring-wrap">
            <svg viewBox="0 0 100 100" class="ring">
              <circle cx="50" cy="50" r="${r}" class="ring-bg" />
              <circle cx="50" cy="50" r="${r}" class="ring-fg"
                style="stroke:${color};stroke-dasharray:${circ.toFixed(1)};stroke-dashoffset:${dash.toFixed(1)}" />
            </svg>
            <div class="ring-center">
              <div class="ring-pct" style="color:${color}">${active.percent.toFixed(1)}%</div>
              <div class="ring-sub">used</div>
            </div>
          </div>
          <div class="hero-meta">
            <div class="status-pill level-${active.level}">
              <span class="dot" style="background:${color}"></span>
              ${levelLabel(active.level)}
            </div>
            <div class="token-big">
              <strong>${fmtTokens(active.contextTokens)}</strong>
              <span class="muted">/ ${fmtTokens(active.limitTokens)}</span>
            </div>
            <div class="muted small">~${fmtTokens(active.remainingTokens)} tokens remaining</div>
            <div class="model-tag">${esc(active.model)} · #${esc(active.shortId)}</div>
          </div>
        </div>

        <div class="preview-line" title="${esc(active.preview)}">${esc(active.preview)}</div>

        <div class="metrics-grid">
          <div class="metric">
            <span class="muted">Input</span>
            <strong>${fmtTokens(active.inputTokens)}</strong>
          </div>
          <div class="metric">
            <span class="muted">Cache</span>
            <strong>${fmtTokens(active.cacheReadTokens)}</strong>
          </div>
          <div class="metric">
            <span class="muted">Output</span>
            <strong>${fmtTokens(active.outputTokens)}</strong>
          </div>
          <div class="metric">
            <span class="muted">Turns/Calls</span>
            <strong>${active.userTurns} / ${active.plannerCalls}</strong>
          </div>
        </div>

        ${
          active.level !== "ok"
            ? `<div class="alert-box level-${active.level}">
                ${
                  active.level === "critical"
                    ? "Context window is nearly full! Summarize progress and start a fresh conversation (or run <code>/compact</code>)."
                    : "Context usage exceeded your warning threshold. Consider summarizing at a clean checkpoint."
                }
              </div>`
            : ""
        }

        <div class="actions">
          ${
            canSendMessage
              ? `<button class="btn primary" id="btn-handoff">✨ Summarize &amp; Handoff</button>`
              : ""
          }
          <button class="btn" id="btn-refresh">🔄 Refresh</button>
        </div>
      </div>
    `;
  }

  const settingsHtml = showSettings
    ? `
      <div class="card settings">
        <div class="section-title">Thresholds &amp; Model Limits</div>
        <div class="form-row">
          <label>Gemini Limit (tokens)</label>
          <div class="preset-group">
            <button class="chip ${geminiLimit === 200000 ? "active" : ""}" data-preset="200000">200k soft</button>
            <button class="chip ${geminiLimit === 500000 ? "active" : ""}" data-preset="500000">500k</button>
            <button class="chip ${geminiLimit === 1000000 ? "active" : ""}" data-preset="1000000">1M hard</button>
          </div>
          <input id="inp-gemini" type="number" step="10000" min="10000" value="${geminiLimit}" />
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>Warning (%)</label>
            <input id="inp-warn" type="number" min="10" max="95" value="${cfg.warn_percent}" />
          </div>
          <div class="form-row">
            <label>Critical (%)</label>
            <input id="inp-crit" type="number" min="15" max="99" value="${cfg.critical_percent}" />
          </div>
        </div>
        <div class="form-row">
          <label>In-Chat Hook Display Mode</label>
          <select id="inp-mode">
            <option value="always" ${cfg.display_mode === "always" ? "selected" : ""}>Show compact bar every turn</option>
            <option value="warn_only" ${cfg.display_mode === "warn_only" ? "selected" : ""}>Only alert above warning threshold</option>
          </select>
        </div>
        <div class="actions">
          <button class="btn primary" id="btn-save-cfg">Save</button>
          <button class="btn" id="btn-close-cfg">Cancel</button>
        </div>
      </div>
    `
    : "";

  const listHtml = latestSnapshot.sessions
    .map((s) => {
      const isSelected = active && s.conversationId === active.conversationId;
      const pct = Math.min(100, Math.max(0, s.percent));
      const color = levelColor(s.level);
      return `
        <div class="session-item ${isSelected ? "selected" : ""}" data-conv="${esc(s.conversationId)}">
          <div class="session-head">
            <span class="session-title" title="${esc(s.preview)}">${esc(s.preview)}</span>
            <span class="session-pct" style="color:${color}">${s.percent.toFixed(1)}%</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct.toFixed(1)}%;background:${color}"></div>
          </div>
          <div class="session-foot">
            <span>${fmtTokens(s.contextTokens)} / ${fmtTokens(s.limitTokens)}</span>
            <span>${esc(s.model)} · ${esc(s.updatedAt)}</span>
          </div>
        </div>
      `;
    })
    .join("");

  root.innerHTML = `
    <div class="wrap">
      <header class="topbar">
        <div class="brand">
          <span class="live-dot"></span>
          <strong>Context Monitor</strong>
          <span class="muted small">${esc(latestSnapshot.updatedAt)}</span>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn ${autoFollow ? "active" : ""}" id="btn-follow" title="Auto-follow latest active conversation">
            ${autoFollow ? "📌 Auto-follow" : "📌 Pinned"}
          </button>
          <button class="icon-btn ${showSettings ? "active" : ""}" id="btn-settings" title="Settings">⚙️</button>
        </div>
      </header>

      ${toastMsg ? `<div class="toast">${esc(toastMsg)}</div>` : ""}
      ${settingsHtml}
      ${heroHtml}

      <div class="section-header">
        <span class="section-title">Recent Sessions (${latestSnapshot.sessions.length})</span>
        <span class="muted small">Click to inspect</span>
      </div>
      <div class="session-list">${listHtml}</div>
    </div>
  `;

  bindEvents();
}

function bindEvents(): void {
  document.getElementById("btn-refresh")?.addEventListener("click", () => {
    void pollSnapshot(true);
  });

  document.getElementById("btn-follow")?.addEventListener("click", () => {
    autoFollow = !autoFollow;
    if (autoFollow) selectedConvId = null;
    render();
  });

  document.getElementById("btn-settings")?.addEventListener("click", () => {
    showSettings = !showSettings;
    render();
  });

  document.getElementById("btn-close-cfg")?.addEventListener("click", () => {
    showSettings = false;
    render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById("inp-gemini") as HTMLInputElement | null;
      if (inp && btn.dataset.preset) inp.value = btn.dataset.preset;
    });
  });

  document.getElementById("btn-save-cfg")?.addEventListener("click", async () => {
    const geminiEl = document.getElementById("inp-gemini") as HTMLInputElement | null;
    const warnEl = document.getElementById("inp-warn") as HTMLInputElement | null;
    const critEl = document.getElementById("inp-crit") as HTMLInputElement | null;
    const modeEl = document.getElementById("inp-mode") as HTMLSelectElement | null;
    try {
      const res = await app.callServerTool({
        name: "save_context_config",
        arguments: {
          gemini_limit: Number(geminiEl?.value || 1000000),
          warn_percent: Number(warnEl?.value || 70),
          critical_percent: Number(critEl?.value || 85),
          display_mode: modeEl?.value || "always",
        },
      });
      if (res.structuredContent) {
        latestSnapshot = res.structuredContent as unknown as Snapshot;
      }
      showSettings = false;
      showToast("Settings saved");
    } catch (err) {
      showToast(`Save failed: ${String(err)}`);
    }
  });

  document.getElementById("btn-handoff")?.addEventListener("click", async () => {
    try {
      await app.sendMessage({
        role: "user",
        content: [
          {
            type: "text",
            text: "Please generate a structured handoff summary of this conversation (Goal, Completed Work, Key Files, Current State & Next Steps, and Constraints) so I can paste it into a fresh conversation.",
          },
        ],
      });
      showToast("Handoff summary requested");
    } catch (err) {
      showToast(`Failed to send: ${String(err)}`);
    }
  });

  document.querySelectorAll<HTMLElement>(".session-item").forEach((el) => {
    el.addEventListener("click", () => {
      const cid = el.dataset.conv || null;
      if (cid) {
        selectedConvId = cid;
        autoFollow = false;
        render();
      }
    });
  });
}

async function pollSnapshot(manual = false): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const res = await app.callServerTool({
      name: "get_context_snapshot",
      arguments: { limit: 15 },
    });
    if (res.structuredContent) {
      latestSnapshot = res.structuredContent as unknown as Snapshot;
      render();
      if (manual) showToast("Refreshed");
    }
  } catch {
    // ignore transient polling errors
  } finally {
    inFlight = false;
  }
}

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    latestSnapshot = result.structuredContent as unknown as Snapshot;
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init(): Promise<void> {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
  canSendMessage = Boolean(caps?.message);

  if (!latestSnapshot) {
    await pollSnapshot(false);
  } else {
    render();
  }

  window.setInterval(() => {
    if (!showSettings) {
      void pollSnapshot(false);
    }
  }, 2000);
}

void init();
