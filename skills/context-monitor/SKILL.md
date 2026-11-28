---
name: context-monitor
description: >-
  Check context window token usage for the current or all recent Antigravity
  conversations, open the real-time side-pane monitor, or generate a structured
  handoff summary before starting a new conversation.
---

# Context Monitor Skill

This skill pairs with the bundled `PreInvocation` lifecycle hook and the
real-time side-pane MCP App.

## 1. Check Context Usage

- To open the live side-pane dashboard, invoke the `open_context_monitor` MCP tool.
- To inspect usage inline via CLI:
  - List all recent conversations:
    `node "<plugin_root>/hooks/check_context.mjs" --list-all --limit 15`
  - Inspect a specific transcript:
    `node "<plugin_root>/hooks/check_context.mjs" --current "<path/to/transcript.jsonl>"`

## 2. Generate a Handoff Summary

When context usage approaches the limit or the user asks to hand off to a fresh
conversation, produce a copy-ready Markdown **Handoff Summary** containing:

1. **Goal**: What the user is trying to accomplish.
2. **Completed**: Key decisions, files created/modified (with paths), and verified results.
3. **Current State & Next Steps**: Remaining tasks and open blockers.
4. **Constraints & Preferences**: Important conventions, environment details, or pitfalls.

Also remind the user they can either paste the summary into a new conversation
or run `/compact` to compress the current session in place.
