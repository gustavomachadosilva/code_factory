# 🏭 Code Factory

**An open-source, game-inspired desktop orchestrator for AI coding agents.**  
Turn your GitHub Issues into packages moving along a live factory conveyor belt — where each station is a specialized AI agent equipped with pluggable skills, running locally on your own CLI subscriptions with minimal RAM overhead.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Status: Planning / Phase 1](https://img.shields.io/badge/Status-Phase%201%20Planning-amber.svg)](#roadmap)
[![Stack: Tauri v2 + Rust + React](https://img.shields.io/badge/Stack-Tauri%20v2%20%7C%20Rust%20%7C%20React%20TS-cyan.svg)](#architecture)

---

## ✨ Why Code Factory?

Running multiple AI coding agents in parallel usually means juggling scattered terminals, losing track of which branch is blocked, and burning tokens without visibility.

**Code Factory** combines the visual clarity of a **factory conveyor belt** with the structured workflow of a **Kanban board**:

- **Live Schematic Conveyor Belt & Kanban Toggle:** Watch GitHub Issues move across stations (`Intake → Triage → Architect → Coder → QA Test → PR Ship`) with live progress rings, automated QA retry loops, and instant 1-click switching to a classic Kanban view.
- **Built for Your Monthly Plans (CLI-First):** Orchestrates local coding CLIs you already pay for — starting with **Claude Code (`claude`)** and **Antigravity CLI (`agy`)** — with zero extra per-token API fees and built-in safeguards against accidental API key billing.
- **Single Continuous Chat per Package:** Click any package on the belt to see its summary and chat directly with its active agent — answer clarifying questions, steer instructions mid-run, or hot-inject skills, all preserved across station handoffs.
- **Human-in-the-Loop Control Bay:** Whenever an agent asks a question (`?`), hits a retry limit, needs spec clarification, or finishes a PR, the package surfaces in a dedicated **Human Review Queue** with diff inspection and native desktop notifications.
- **Pluggable Skills Armory:** Equip reusable skill cartridges onto individual stations or trigger them automatically from GitHub labels (e.g., `label:frontend → React Patterns`).
- **Encrypted `.env` Vault & Token Telemetry:** Manage project environment tokens (`Name + Value`) encrypted locally with AES-256-GCM + OS Keychain, restrict which stations can access each secret, scrub secrets from logs automatically, and monitor **session & weekly token usage** per station and model.
- **Ultra-Lightweight Desktop Footprint:** Built with **Tauri v2 + Rust** (~50–80 MB RAM) so your machine's CPU and memory stay free for parallel `git worktree` builds, tests, and agents.

---

## 🏗️ Architecture

Code Factory runs as a **single native desktop binary** with zero Node.js sidecar in production:

- **Desktop Shell & Local Engine (`src-tauri/` — Rust):**
  - `Tauri v2` native window, system tray, notifications, and in-memory IPC (`invoke` / `emit`)
  - `tokio` async orchestrator, deterministic package state machine, and circuit breakers
  - Pluggable `AgentRunner` trait (`ClaudeCodeRunner`, `AgyRunner`, extensible to other CLIs)
  - Embedded local MCP bridge exposing `ask_human` so CLI agents can pause and request human input
  - Isolated `git worktree` manager (one branch & workspace per GitHub Issue)
  - Embedded `SQLite` (`rusqlite`) + encrypted `.env` Vault (`aes-gcm` + `keyring`)
- **Frontend UI (`src/` — React + TypeScript + Vite + Tailwind CSS):**
  - Schematic Factory Floor canvas, Kanban Board, Package Chat Drawer, Human Review Bay, Skills Armory, and `.env` Vault & Token Usage dashboard

---

## 🗺️ Roadmap

- [ ] **Phase 1 — Foundation, `.env` Vault & CLI Detection:** Tauri v2 + React/TS scaffold, embedded SQLite schema, encrypted `.env` Vault (Keychain + AES-256-GCM), `claude`/`agy` CLI detection, station model configuration, local repo registration, and Session/Weekly Token HUD.
- [ ] **Phase 2 — Live Conveyor Belt, Worktrees & Package Chat:** Isolated `git worktree` lifecycle, `ClaudeCodeRunner` & `AgyRunner` adapters, local MCP `ask_human` bridge (`?` badge + Human Review), Schematic Factory Floor UI, and continuous Package Chat Drawer.
- [ ] **Phase 3 — QA Retry Loops, PR Ship & Skills Armory:** Automated `QA → Coder` retry loop with circuit breakers, real GitHub PR creation & Human Review diff/merge deck, and Skills Armory with label-based auto-equip rules.
- [ ] **Phase 4 — Kanban View, Weekly Telemetry & Native Polish:** Mirrored Kanban board, 7-day token consumption charts, macOS menu bar tray, and native desktop notifications.

---

## 💻 Prerequisites (Planned for Development)

- **Rust & Cargo** (for Tauri v2 backend)
- **Node.js 20+** & `npm` (for Vite/React frontend bundling)
- **Git** & **GitHub CLI (`gh`)** or a GitHub Personal Access Token
- At least one supported coding CLI installed locally:
  - [`agy`](https://antigravity.google/) (Antigravity CLI)
  - [`claude`](https://docs.anthropic.com/en/docs/claude-code) (Claude Code CLI)

---

## 🤝 Contributing

**Code Factory** is 100% open source and free for everyone to use, fork, and improve.  
We are currently in **Phase 1 planning & initial scaffolding**. Issues, feature ideas, new CLI runner adapters, and pull requests are very welcome!

### Branching Workflow

Direct pushes to the main branches are blocked — all changes must go through a Pull Request following this promotion flow:

```text
feature/*  ──▶  dev  ──▶  staging  ──▶  production
```

1. Create your feature branch from `dev` (e.g., `feat/phase-1-vault`, `fix/worktree-cleanup`).
2. Open a Pull Request targeting **`dev`**.
3. Promote tested changes via PR from **`dev` → `staging`**, and from **`staging` → `production`** for releases.

---

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for full details.
