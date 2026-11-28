# Antigravity Context Monitor (English Edition)

Real-time context window usage monitor for **every Google Antigravity conversation**, so you always know when to summarize and hand off to a fresh session before hitting limits or losing response quality.

## Features

- **Live Side-Pane Dashboard (MCP App)**: Sits right next to your conversation and polls local `transcript.jsonl` files every 2 seconds for exact `input_tokens + cache_read_tokens + output_tokens` — **zero model tokens consumed**.
- **Auto-Follow + All Recent Sessions**: Automatically tracks your currently active conversation, or click any session in the list to pin and inspect it.
- **One-Click Handoff Summary**: Click **✨ Summarize & Handoff** directly inside the side pane to generate a copy-ready handoff prompt for a new conversation.
- **Zero-Token In-Chat Hook Alerts**: Uses a `PreInvocation` lifecycle hook with `metadata.user_markdown` to display a compact progress bar at the start of each turn, with automatic yellow (`70%`) and red (`85%`) alerts.
- **Built-in Settings Drawer (⚙️)**: Switch Gemini between `200k soft limit`, `500k`, and `1M hard limit`, adjust warning/critical thresholds, and toggle hook display mode (`always` vs `warn_only`).
- **Zero Runtime Dependencies · Cross-Platform**: Pure Node.js (>= 18) standard library backend + pre-bundled single-file HTML UI. Works out of the box on Windows, macOS, and Linux.

## Installation

### Option 1: Install via Antigravity CLI (Recommended)

```bash
agy plugin install https://github.com/Tosia711/antigravity-context-monitor-en
```

### Option 2: Clone directly into your Antigravity plugins folder

```bash
git clone https://github.com/Tosia711/antigravity-context-monitor-en ~/.gemini/config/plugins/context-monitor
```

Antigravity discovers and enables the plugin automatically — no restart required.

## Usage

1. **Open the Side-Pane Dashboard**: Click **`+`** at the top of the right auxiliary pane → select **`Context Monitor`**.
2. **Full-Page Overview**: Click **`Context Monitor`** in the left sidebar.
3. **In-Chat Commands**: Ask the agent to *"show context usage across all conversations"* or *"generate a handoff summary"*.

## Development (Optional)

The pre-built `ui/dist/app.html` is committed to the repository so end users do not need to build anything. To modify the UI:

```bash
cd ui
npm install
npm run build
```

## License

MIT
