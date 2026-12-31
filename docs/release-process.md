# Release Process

Dewdrop uses Semantic Versioning (`MAJOR.MINOR.PATCH`) and controlled GitHub Releases triggered by version tags.

See [Microsoft Store distribution](microsoft-store.md) for first publication and automated MSIX updates.

## Version Management

Version strings must match across three files before tagging a release:

1. `package.json` (`"version"`)
2. `src-tauri/tauri.conf.json` (`"version"`)
3. `src-tauri/Cargo.toml` (`version = "..."`)

## Preparing a Release

1. Update the version in all three manifest files and refresh `Cargo.lock` if needed.
2. Move items from `[Unreleased]` in `CHANGELOG.md` into a new dated version section (`## [X.Y.Z] - YYYY-MM-DD`).
3. Run the full verification suite locally:
   ```bash
   pnpm check
   pnpm tauri build
   ```
4. Commit the version bump using Conventional Commits: `chore(release): prepare vX.Y.Z`.
5. Create and push an annotated tag:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin main --tags
   ```

## Automated Build & Draft Release

Pushing a `v*.*.*` tag triggers `.github/workflows/release.yml`:

- Verifies that the Git tag matches `package.json`, `tauri.conf.json`, and `Cargo.toml`.
- Builds the Windows installers (`.exe` NSIS and `.msi`).
- Generates a `checksums.txt` file containing SHA-256 hashes for every installer artifact.
- Creates a **draft** GitHub Release containing the artifacts and checksums.

Maintainers review the draft release notes, download and verify the installers, and publish manually. Releases are never auto-published without maintainer review.

## Code Signing & SignPath Readiness Plan

Windows code signing is **not yet enabled** in the repository (`v0.4.0` pre-release installers and executables are unsigned). An application for free open-source code signing has been submitted to **SignPath Foundation** (pending external approval; do not re-apply).

### Planned SignPath Integration Architecture

Once SignPath Foundation onboarding is approved, signing will be integrated strictly in the protected tag/manual release pipeline (`.github/workflows/release.yml`):

1. **Signing Scope:**
   - **Application Binary:** `dewdrop.exe` (before bundling or via Tauri sign hook).
   - **NSIS Installer:** `Dewdrop_<version>_x64-setup.exe` (including uninstaller).
   - **MSI Installer:** `Dewdrop_<version>_x64_en-US.msi`.
2. **Protected Release Configuration & Approval:**
   - Store SignPath organization/project/signing-policy identifiers and API token exclusively in a protected GitHub Release environment (never exposed to PR workflows, `ci.yml`, `build.yml`, or forks).
   - Require manual maintainer approval on the protected GitHub Release environment before signing runs.
   - Keep `pnpm dev:app`, `pnpm qa:build`, and PR `Desktop Build` artifacts **unsigned**.
3. **Verification & Artifact Integrity:**
   - Verify Authenticode signatures in `release.yml` using `signtool verify /pa /v` on `dewdrop.exe`, the `.exe` installer, and the `.msi` installer after signing.
   - Compute and verify SHA-256 `checksums.txt` **after** signing so published hashes match the final signed installers.
   - Historical unsigned releases (`v0.1.0`–`v0.4.0`) will remain unmodified.

## Rollback

- **Before publishing:** Delete the draft release and delete the tag (`git push origin :refs/tags/vX.Y.Z`).
- **After publishing:** Mark the faulty release as deprecated or pre-release in GitHub Releases, document the issue in `CHANGELOG.md`, and issue a patch release (`vX.Y.(Z+1)`).
