# Contributing to Dewdrop

Thank you for your interest in contributing to Dewdrop. Whether you are fixing a small bug, improving documentation, or proposing a feature, your help is welcome.

## Ways to Contribute

- **Report bugs:** Share reproducible issues using the [Bug Report template](./.github/ISSUE_TEMPLATE/bug_report.yml).
- **Suggest enhancements:** Propose focused improvements via the [Feature Request template](./.github/ISSUE_TEMPLATE/feature_request.yml).
- **Improve documentation:** Clarify setup steps, architecture notes, or troubleshooting guides under [docs/](./docs/README.md).
- **Submit code:** Pick up open issues or fix bugs via pull requests.

## Prerequisites and Local Setup

See [docs/development.md](./docs/development.md) for platform prerequisites (Node.js, pnpm, Rust, MSVC Build Tools, WebView2) and setup instructions.

```bash
git clone https://github.com/MohitXCode/Dewdrop.git
cd Dewdrop
pnpm install
pnpm tauri dev
```

## Repository Structure

| Directory            | Purpose                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| `src/`               | React 19 + TypeScript frontend, design tokens, Zustand store, and UI tests     |
| `src-tauri/`         | Tauri v2 configuration, Rust backend services, SQLite migrations, and commands |
| `tests/integration/` | Cross-layer frontend workflow tests                                            |
| `docs/`              | Permanent user, contributor, and architecture documentation                    |
| `.github/`           | Issue/PR templates, Dependabot config, and GitHub Actions workflows            |

## Branch and Commit Conventions

- **Default branch:** `main` (protected by the **`Protect main`** ruleset, ID `30091539`)
- **Direct pushes blocked:** Never push directly to `main`, force-push `main`, or delete `main`. Always branch from an updated `main`.
- **Branch names:** Use short descriptive prefixes such as `feature/task-filtering`, `fix/window-restore`, `docs/setup-guide`, or `chore/update-deps`.
- **Commit messages:** Follow [Conventional Commits](https://www.conventionalcommits.org/):
  - `feat: add task priority toggle`
  - `fix: clamp restored window coordinates`
  - `docs: clarify Windows build prerequisites`
  - `refactor: simplify task reorder transaction`
  - `test: cover invalid task title rejection`
  - `chore: update dependencies`
  - `ci: cache Cargo artifacts in build workflow`

## Coding Standards and Testing

- Keep Dewdrop **local-first, privacy-focused, and minimal**. Do not introduce cloud services, telemetry, or unnecessary dependencies.
- Use strict TypeScript (`import type` for type-only imports), semantic accessible HTML, and centralized CSS tokens in `src/styles/tokens.css`.
- Write idiomatic Rust with structured `AppError` handling and parameterized SQLite queries. Never expose raw SQL execution to the frontend.
- Add or update unit/integration tests for behavioral changes.

Run the full verification suite before opening a pull request:

```bash
pnpm check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

## Pull Request Process

1. Start from an updated `main` branch (`git checkout main && git pull origin main`) and create a dedicated feature branch. (External contributors should fork the repository first.)
2. Make focused changes with Conventional Commits, add tests, and update `docs/` and `CHANGELOG.md` (`[Unreleased]`) when user-facing behavior or architecture changes.
3. Verify all checks pass locally (`pnpm check` and `clippy`).
4. Open a pull request against `main` and complete the [Pull Request template](./.github/PULL_REQUEST_TEMPLATE.md).
5. Keep your branch up to date with `main`, resolve all outstanding review conversations, and wait for the three required status checks to pass:
   - `Frontend Checks & Build`
   - `Rust Checks & Tests (Windows)`
   - `Build Windows Desktop Bundle`
6. Never bypass or disable branch protection. Maintainers review and merge pull requests once authorized and all requirements pass.

## Community Standards

All contributors are expected to follow our [Code of Conduct](./CODE_OF_CONDUCT.md).
