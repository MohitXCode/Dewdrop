# AGENTS.md

Instructions for AI coding agents working on Dewdrop.

## Project Overview

Dewdrop is a local-first, offline-first desktop to-do widget built with Tauri v2, Rust, React, TypeScript, and SQLite. It targets Windows 10 and Windows 11 as its primary platform, with macOS and Linux planned.

## Technology Stack

- **Desktop shell & backend:** Tauri v2, Rust, `rusqlite` (bundled SQLite), `serde`, `thiserror`
- **Frontend:** React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, Lucide React, Zustand
- **Testing:** Vitest, React Testing Library, `cargo test`
- **Tooling:** pnpm, ESLint, Prettier, `rustfmt`, `clippy`

## Core Engineering Workflow

Every AI agent working on this repository must follow these rules:

1. **Inspect before editing:** Read the relevant architecture, existing modules, and callers before changing code.
2. **Preserve existing behavior:** Keep working features, tests, and user data intact. Never perform unrelated large-scale refactoring.
3. **Reuse existing patterns:** Reuse existing components, Zustand store actions, service adapters, and CSS design tokens instead of duplicating implementations.
4. **Follow the design system:** Define colors, radii, shadows, and motion timings in `src/styles/tokens.css`. Avoid hardcoded colors in components.
5. **Minimal dependencies:** Never introduce unnecessary npm or Cargo dependencies.
6. **Local-first only:** Never add cloud sync, authentication, telemetry, analytics, ads, or outbound network requests without explicit user instruction.
7. **Backend-owned persistence:** All SQLite queries, migrations, and input validation live in Rust (`src-tauri/src/services/` and `src-tauri/src/database/`). Do not expose raw SQL execution to the frontend.
8. **Thin command layer:** `src-tauri/src/commands/` must only deserialize arguments, delegate to `services/`, and update window state where required.
9. **Least-privilege capabilities:** Keep `src-tauri/capabilities/default.json` minimal. Grant only permissions actively used by the widget.
10. **Keep docs synchronized:** Update relevant files under `docs/` and `CHANGELOG.md` (`[Unreleased]`) when behavior, architecture, or configuration changes.
11. **Keep the repository clean:** Never commit secrets, personal paths, or local databases. Never create stray AI summary, status, or scratch Markdown files in the repository.
12. **Verify honestly:** Run relevant checks before finishing and never claim unverified functionality works.
13. **Never merge or publish without authorization:** Follow the branch protection workflow below. Do not push commits, merge pull requests, tag releases, or publish artifacts unless explicitly asked.
14. **Never touch the production database in development or QA:** Always use `pnpm dev:app` (`app.dewdrop.desktop.dev`), `pnpm qa:dev`, or `pnpm qa:build` / `pnpm qa:launch` (`app.dewdrop.desktop.qa`) for desktop testing. Never launch development or automated tests against `app.dewdrop.desktop`. Windows Tauri `app_data_dir()` ignores `$env:APPDATA` overrides.

## Directory Responsibilities

| Path                      | Responsibility                                           |
| ------------------------- | -------------------------------------------------------- |
| `src/components/ui/`      | Reusable low-level UI primitives                         |
| `src/components/layout/`  | Window chrome and layout containers                      |
| `src/features/`           | Feature-scoped UI (`tasks/`, `settings/`)                |
| `src/services/`           | Typed Tauri IPC adapter and browser preview fallback     |
| `src/stores/`             | Zustand state stores                                     |
| `src/styles/`             | Design tokens and global stylesheets                     |
| `src/types/`              | Shared TypeScript interfaces mirroring Rust models       |
| `src/utils/`              | Pure frontend utilities                                  |
| `src-tauri/migrations/`   | Forward-only SQLite schema migrations                    |
| `src-tauri/src/commands/` | Tauri `#[tauri::command]` handlers                       |
| `src-tauri/src/database/` | SQLite connection management and migration runner        |
| `src-tauri/src/models/`   | Rust domain structs and structured `AppError`            |
| `src-tauri/src/services/` | Business logic, validation, and Rust unit tests          |
| `tests/integration/`      | Cross-layer frontend workflow tests                      |
| `docs/`                   | Permanent technical, user, and contributor documentation |

## Development Commands

```bash
pnpm dev           # Start Vite frontend dev server (browser preview)
pnpm dev:app       # Launch isolated Dev desktop app (app.dewdrop.desktop.dev)
pnpm qa:dev        # Launch isolated QA desktop app in dev mode (app.dewdrop.desktop.qa)
pnpm qa:build      # Build isolated QA release binary (src-tauri/target/qa/dewdrop-qa.exe)
pnpm qa:launch     # Launch isolated QA release binary
pnpm build         # Typecheck and build frontend bundle
pnpm tauri build   # Build production desktop installers (app.dewdrop.desktop)
pnpm lint          # Run ESLint
pnpm format:check  # Check Prettier formatting
pnpm typecheck     # Run TypeScript compiler check
pnpm test          # Run Vitest unit and integration tests
pnpm test:rust     # Run Rust unit tests
pnpm check         # Run format, lint, typecheck, JS tests, and Rust tests
```

## Coding Conventions

- **TypeScript:** Strict mode (`noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`). Avoid `any`. Use inline type imports (`import type`).
- **React:** Functional components only. Keep state close to where it is needed. Ensure semantic HTML, keyboard navigation, and accessible labels.
- **Rust:** Idiomatic Rust with structured `AppError`. Avoid `unwrap()` and `expect()` outside tests. Use parameterized SQL queries exclusively.
- **Git:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `ci:`, `perf:`) and Semantic Versioning.

## Definition of Done

1. Relevant unit and integration tests pass.
2. `pnpm check` passes (`format:check`, `lint`, `typecheck`, `test`, `test:rust`).
3. `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` passes when Rust code changes.
4. `docs/` and `CHANGELOG.md` reflect any behavioral or architectural updates.
5. Working tree contains no temporary files, unused assets, or personal configuration.

## Branch Protection & Git Workflow

`main` is protected by the active GitHub ruleset **`Protect main`** (ID `30091539`). Every change must follow this workflow:

- **Never push directly to `main`**, never force-push `main`, and never delete `main`.
- **Never disable or bypass branch protection** rules.
- Always start from an updated `main` branch (`git checkout main && git pull origin main`).
- Create a dedicated branch for every change and commit using Conventional Commits.
- Open a pull request targeting `main`, keep the branch up to date with `main`, and resolve all review conversations before merging.
- Wait for all required status checks to pass before merging:
  - `Frontend Checks & Build`
  - `Rust Checks & Tests (Windows)`
  - `Build Windows Desktop Bundle`
- Obtain explicit authorization before merging pull requests, tagging releases, or publishing artifacts.

## Sensitive Files

Modify the following files only with a clear reason and careful review:

- `src-tauri/capabilities/default.json` (security boundary)
- `src-tauri/tauri.conf.json` (CSP, window flags, bundle identifiers)
- `src-tauri/migrations/*` (existing migrations must remain immutable once released)
- `.github/workflows/*` (CI/CD and release security)
