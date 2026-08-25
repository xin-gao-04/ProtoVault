# ProtoVault

[![CI](https://github.com/xin-gao-04/ProtoVault/actions/workflows/ci.yml/badge.svg)](https://github.com/xin-gao-04/ProtoVault/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-4d8dff)
![Version](https://img.shields.io/badge/version-0.2.2-8b5cf6)
![Status](https://img.shields.io/badge/status-MVP%20preview-f59e0b)

ProtoVault is a Windows-first desktop workbench for managing C++ data protocol assets.

It is not a plain header editor. ProtoVault scans C++ headers, builds a protocol IR, lets you inspect and edit structs/enums/fields, analyzes ABI layout, synchronizes comments and source changes, generates reports, tracks semantic changes with Git baselines, and models protocol traffic on a network data-flow canvas.

> Current state: `v0.2.2` protocol-governance preview. The primary workflow is DataContract-first: project publish/subscribe selections derive the network topology, and generated C client libraries are accepted only after the built-in Mock configure/build/test regression passes. The Windows package includes Git and Clang; code signing, auto update, and full C++ parser-service extraction remain on the roadmap.

## Screenshots

### Protocol workbench

Browse headers as an Obsidian-like tree, open protocol tabs, edit field comments inline, inspect ABI layout, and keep diagnostics visible.

![ProtoVault protocol workbench](doc/assets/readme-workbench.png)

### Network data-flow canvas

Model distributed simulation/runtime nodes, communication links, and protocol bindings. The data-flow canvas highlights producer → link/protocol payload → consumer relationships with bandwidth estimates.

![ProtoVault data-flow canvas](doc/assets/readme-flow-canvas.png)

### Source Control / Git workflow

The left Source Control view follows the VS Code mental model: current changes, staged changes, commit message, branch/tag context, expandable commit graph, and diff tabs in the center editor.

![ProtoVault source control view](doc/assets/readme-source-control.png)

## Why ProtoVault exists

Large simulation, radar, robotics, game, and industrial-control projects often keep critical data contracts in C++ headers. Over time, those headers become hard to audit:

- Which structs are protocol assets and which are implementation details?
- Did a field rename break compatibility or just change a label?
- What is the actual `sizeof`, field offset, padding, and pack behavior?
- Which distributed node produces or consumes a protocol?
- What changed between a baseline tag and the current working tree?
- Can a non-C++ specialist understand the data contract without reading every header?

ProtoVault turns C++ headers into a structured, inspectable, versioned protocol workspace.

## Feature overview

- Workspace opening and recursive header discovery, including empty directories.
- Workspace-scoped additional include paths for external Header dependencies; they are persisted locally and passed to Clang as `-I` without importing third-party directories into the protocol tree.
- C++ header scanning through Clang AST.
- Protocol IR for files, namespaces, structs, enums, fields, type refs, layout, metadata, diagnostics, snapshots/baselines, and semantic changes.
- Struct/enum/field CRUD from the tree, context menu, F2, and editable tables.
- Header source tabs with save/reparse flow and parse-error recovery.
- Field and type comments synchronized back to header source.
- ABI layout summary: size, alignment, offset, padding, pack, enum underlying type.
- Protocol Lint, Markdown documentation, and semantic Diff reports.
- Obsidian-inspired layout, themes, tree search, tabs, split panes, app-level modal dialogs, and viewport-aware automatic layout adaptation.
- Protocol relationship graph for header/type dependencies.
- Read-only project topology derived automatically from C Client/JOSim Profile publish/subscribe selections, with searchable project/stage filters and non-blocking integrity warnings.
- Ontology-backed DataContract workspace for governing semantic identity, SemVer, lifecycle, owner, Struct binding, Topic, time/unit semantics, publication period, cache TTL, and immutable version evolution.
- C client-library generation with typed `set_*`/`get_*` cache APIs, background periodic publishing, ZeroMQ and mock transport adapters, plus one-click CMake configure/build/CTest Mock acceptance.
- Source Control view for Git status, staging, commit, branch/tag context, commit graph, and file-level diffs.
- Local AI help assistant with bounded project context, Ollama and OpenAI-compatible runtime adapters, three-stage runtime diagnostics, timeout/fallback handling, and an enforced explain-only product boundary.
- Windows installer and portable package via electron-builder.

## Supported C++ header scope

ProtoVault intentionally supports a bounded C++ subset for MVP reliability.

Supported:

- `struct`
- `enum` and `enum class`
- namespace and nested namespace declarations
- fixed-width integer types, floats, bool, char
- struct and enum references
- fixed-size arrays
- limited `typedef` and `using`
- `#include`
- limited `#pragma pack`

Out of editable IR scope:

- macro-generated structs
- complex conditional compilation
- templates
- inheritance
- runtime containers
- functions and methods
- arbitrary C++ metaprogramming

Unsupported constructs should produce diagnostics with source locations instead of being silently ignored.

## Quick start

### Prerequisites

For running the packaged Windows app:

- Windows 10/11
- No separate Git or LLVM/Clang installation is required. The Windows installer bundles the Git and Clang toolchain used by ProtoVault.
- A local AI runtime is optional. Ollama works by default; llama.cpp, Foundry Local, or another service can be connected through an OpenAI-compatible endpoint.

For development and building the installer:

- Windows 10/11
- Node.js 22 or newer
- pnpm 11
- CMake 3.25 or newer
- Visual Studio 2022 Build Tools with the C++ workload
- LLVM/Clang available on PATH, installed in a standard Windows location, or configured through `PROTOVAULT_LLVM_ROOT`
- Git for Windows available on PATH, installed in a standard Windows location, or configured through `PROTOVAULT_GIT_ROOT`

### Install dependencies

```powershell
pnpm install
```

### Start the desktop app

```powershell
pnpm dev
```

In the app, click **加载示例项目** to load the bundled sample workspace.

The workbench adapts automatically to the available window size. Wide and standard windows retain all three panes; compact windows keep the protocol tree and automatically hide the read-only Inspector; narrow windows prioritize the editor and automatically hide both side panes. The edge arrows can temporarily reopen an automatically hidden pane, while the user's normal collapse and width preferences remain persisted. Short windows reduce toolbar and dock density, and each long pane keeps its own scrollbar instead of expanding the whole application.

DataContract/code-generation workflow: open **Topic 工程** before the network map, or right-click a Struct and choose **创建 Topic 契约…**. The simplified editor guides the contract through draft, review and approval. Projects then select each approved DataContract as publish, receive or both; the network map is generated from those selections and is no longer edited separately. Use **项目生成** for a JOSim Gateway or **C 客户端库** for a transport-neutral C library. See [项目驱动拓扑与 AFSIM 示例设计](doc/项目驱动拓扑与AFSIM示例设计.md) and [本体化 DataContract 与 C 客户端生成设计](doc/本体化DataContract与C客户端生成设计.md).

Local AI defaults to Ollama at `http://127.0.0.1:11434`. To use an OpenAI-compatible local service, set `PROTOVAULT_LOCAL_AI_PROVIDER=openai-compatible` and `PROTOVAULT_LOCAL_AI_ENDPOINT=http://127.0.0.1:8080`; the adapter uses `/v1/models` and `/v1/chat/completions`. See [端侧 AI 集成与离线部署设计](doc/端侧AI集成与离线部署设计.md) for the complete runtime, security, benchmark, and air-gapped deployment design.

### Build the Windows installer

```powershell
pnpm release:installer
```

The installer build runs `scripts/prepare-bundled-tools.ps1` and copies a local LLVM/Clang + Git for Windows toolchain into `apps/desktop/vendor-tools/`. That directory is ignored by Git and packaged as Electron `extraResources`.

Generated artifacts:

- `apps/desktop/release/ProtoVault-0.2.2-Setup-x64.exe`
- `apps/desktop/release/ProtoVault-0.2.2-Portable-x64.exe`

Release binaries are intentionally ignored by Git. Upload them through GitHub Releases or another distribution channel.

## Development commands

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm core:configure
pnpm core:build
pnpm core:test
```

Full release gate:

```powershell
pnpm release:check
```

This runs TypeScript checks, unit tests, desktop production build, Electron E2E, CMake configure/build, and CTest.

## Repository layout

```text
ProtoVault/
  apps/desktop/             Electron + React desktop app
  packages/contracts/       Shared protocol contracts and schema checks
  services/protocol-core/   C++20 protocol service skeleton and CTest target
  fixtures/                 Stable automated-test workspace
  examples/                 Rich sample workspace for manual exploration
  doc/                      Product plans, release notes, manuals, screenshots
  scripts/                  CMake helpers and agent loop scripts
```

Workspace convention:

```text
workspace/
  headers/
  .protocol/
    workspace.json
    ir/
    meta/
    baselines/
    generated/
    reports/
    cache/
    network/
```

## Architecture

```text
Electron / React UI
        │
        │ typed preload API
        ▼
Electron main workspace service
        │
        ├─ Clang AST scanner
        ├─ protocol IR + metadata persistence
        ├─ source rewrite / validation helpers
        ├─ layout, lint, documentation, diff
        ├─ network map and data-flow reports
        └─ Git source-control integration

C++20 protocol-core service skeleton
        └─ prepared for deeper native parsing/service extraction
```

Business APIs are intentionally kept independent from Electron-specific UI concepts so the local service boundary can evolve over time.

## Git baseline workflow

ProtoVault treats Git branch and tag history as the protocol version backbone:

1. Edit headers or protocol metadata in the workbench.
2. Inspect generated semantic changes, layout changes, and diagnostics.
3. Stage and commit from **Source Control**.
4. Create a baseline tag for a known-good protocol version.
5. Use **版本 Diff** to compare the current workspace against a Git tag/baseline.

This replaces the older standalone snapshot workflow and keeps protocol history aligned with normal repository history.

## Documentation

- [Agent development plan](doc/Agent开发计划.md)
- [Release checklist](doc/发布检查清单.md)
- [User manual](doc/ProtoVault使用手册.md)
- [AI assistant knowledge base](doc/ProtoVaultAI功能知识库.md)
- [Full feature mental model](doc/ProtoVault全功能心智模型_v2026-07-05.md)
- [Product audit and P18 architecture upgrade](doc/产品审核与架构升级建议_2026-07-10.md)
- [Development log](doc/开发更新日志.md)

## Roadmap

Near-term:

- Branded application icon.
- Code signing and GitHub Release upload flow.
- More polished Git operations: push/pull, discard, conflict assistance.
- Larger C++ fixture matrix and parser compatibility tests.
- Better first-run onboarding and sample workspace chooser.

Mid-term:

- Background Parser Worker and deeper persistent-index observability.
- Deeper C++ protocol-core service extraction.
- Runtime telemetry import for bandwidth/latency/CPU/GPU bottleneck analysis.
- Richer report export for protocol architecture reviews.
- Optional local AI workflows over workspace-specific protocol knowledge.

## Contributing

The project is still in early MVP shape, so contributions should stay close to the staged plan in `doc/Agent开发计划.md`.

Recommended contribution loop:

1. Open or create an issue describing the protocol-management problem.
2. Add or update fixtures/tests before changing behavior.
3. Keep generated release binaries out of Git.
4. Run `pnpm release:check` before opening a pull request.
5. Document user-facing changes in `doc/开发更新日志.md`.

## License

No open-source license has been selected yet. Treat the repository as source-available until a license file is added.
