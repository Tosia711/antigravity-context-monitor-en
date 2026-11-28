import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const result = await esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  write: false,
});

const jsCode = result.outputFiles[0].text;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Context Monitor</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--color-background-primary, #111318);
    color: var(--color-text-primary, #e5e7eb);
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    font-size: 13px;
    line-height: 1.45;
  }
  .wrap { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .brand { display: flex; align-items: center; gap: 6px; }
  .live-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background: var(--color-text-success, #22c55e);
    animation: pulse 2s infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .topbar-actions { display: flex; gap: 6px; }
  .icon-btn {
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.25));
    background: var(--color-background-secondary, rgba(148,163,184,0.08));
    color: var(--color-text-primary, inherit);
    border-radius: 6px;
    padding: 3px 8px;
    font-size: 11px;
    cursor: pointer;
  }
  .icon-btn.active {
    border-color: var(--color-border-info, #3b82f6);
    background: var(--color-background-info, rgba(59,130,246,0.16));
  }
  .card {
    background: var(--color-background-secondary, rgba(148,163,184,0.07));
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.2));
    border-radius: 10px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .hero.level-warn { border-color: var(--color-border-warning, rgba(245,158,11,0.5)); }
  .hero.level-critical { border-color: var(--color-border-danger, rgba(239,68,68,0.65)); }
  .hero-top { display: flex; align-items: center; gap: 14px; }
  .ring-wrap { position: relative; width: 88px; height: 88px; flex-shrink: 0; }
  .ring { width: 88px; height: 88px; transform: rotate(-90deg); }
  .ring-bg { fill: none; stroke: var(--color-border-secondary, rgba(148,163,184,0.2)); stroke-width: 8; }
  .ring-fg { fill: none; stroke-width: 8; stroke-linecap: round; transition: stroke-dashoffset 0.35s ease; }
  .ring-center {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .ring-pct { font-size: 16px; font-weight: 700; }
  .ring-sub { font-size: 10px; color: var(--color-text-secondary, #9ca3af); }
  .hero-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
  .status-pill {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11px; font-weight: 600;
  }
  .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .token-big { font-size: 16px; }
  .model-tag {
    font-size: 11px;
    color: var(--color-text-secondary, #9ca3af);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .preview-line {
    font-size: 12px;
    color: var(--color-text-secondary, #9ca3af);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    padding-top: 2px;
    border-top: 1px solid var(--color-border-secondary, rgba(148,163,184,0.15));
  }
  .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .metric {
    background: var(--color-background-tertiary, rgba(148,163,184,0.08));
    border-radius: 6px;
    padding: 5px 6px;
    display: flex; flex-direction: column; align-items: center; gap: 1px;
    font-size: 11px;
  }
  .alert-box {
    border-radius: 7px;
    padding: 8px 10px;
    font-size: 12px;
  }
  .alert-box.level-warn {
    background: var(--color-background-warning, rgba(245,158,11,0.15));
    color: var(--color-text-warning, #f59e0b);
  }
  .alert-box.level-critical {
    background: var(--color-background-danger, rgba(239,68,68,0.15));
    color: var(--color-text-danger, #ef4444);
  }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .btn {
    flex: 1;
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.3));
    background: var(--color-background-tertiary, rgba(148,163,184,0.12));
    color: var(--color-text-primary, inherit);
    border-radius: 7px;
    padding: 6px 10px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }
  .btn.primary {
    border-color: var(--color-border-info, #3b82f6);
    background: var(--color-background-info, rgba(59,130,246,0.2));
  }
  .section-header { display: flex; align-items: center; justify-content: space-between; margin-top: 2px; }
  .section-title { font-weight: 600; font-size: 12px; }
  .session-list { display: flex; flex-direction: column; gap: 6px; }
  .session-item {
    background: var(--color-background-secondary, rgba(148,163,184,0.06));
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.16));
    border-radius: 8px;
    padding: 8px 10px;
    cursor: pointer;
    display: flex; flex-direction: column; gap: 5px;
    transition: border-color 0.15s ease;
  }
  .session-item.selected {
    border-color: var(--color-border-info, #3b82f6);
    background: var(--color-background-info, rgba(59,130,246,0.1));
  }
  .session-head { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
  .session-title { font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .session-pct { font-size: 12px; font-weight: 700; flex-shrink: 0; }
  .bar-track {
    height: 5px; border-radius: 999px;
    background: var(--color-border-secondary, rgba(148,163,184,0.2));
    overflow: hidden;
  }
  .bar-fill { height: 100%; border-radius: 999px; transition: width 0.3s ease; }
  .session-foot {
    display: flex; justify-content: space-between; gap: 8px;
    font-size: 11px; color: var(--color-text-secondary, #9ca3af);
  }
  .settings { gap: 8px; }
  .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .form-row { display: flex; flex-direction: column; gap: 4px; }
  .form-row label { font-size: 11px; color: var(--color-text-secondary, #9ca3af); }
  .form-row input, .form-row select {
    width: 100%;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.3));
    background: var(--color-background-primary, #111318);
    color: var(--color-text-primary, inherit);
    font-size: 12px;
  }
  .preset-group { display: flex; gap: 5px; flex-wrap: wrap; }
  .chip {
    border: 1px solid var(--color-border-secondary, rgba(148,163,184,0.3));
    background: transparent;
    color: var(--color-text-primary, inherit);
    border-radius: 999px;
    padding: 2px 8px;
    font-size: 11px;
    cursor: pointer;
  }
  .chip.active {
    border-color: var(--color-border-info, #3b82f6);
    background: var(--color-background-info, rgba(59,130,246,0.2));
  }
  .toast {
    background: var(--color-background-info, rgba(59,130,246,0.2));
    border: 1px solid var(--color-border-info, #3b82f6);
    border-radius: 7px;
    padding: 6px 10px;
    font-size: 12px;
    text-align: center;
  }
  .muted { color: var(--color-text-secondary, #9ca3af); }
  .small { font-size: 11px; }
  .empty { padding: 24px; text-align: center; color: var(--color-text-secondary, #9ca3af); }
</style>
</head>
<body>
<div id="root"></div>
<script>${jsCode}</script>
</body>
</html>`;

fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(path.join("dist", "app.html"), html, "utf-8");
console.log("Built dist/app.html (" + html.length + " bytes)");

