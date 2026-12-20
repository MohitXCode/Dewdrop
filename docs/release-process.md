# Release Process

Dewdrop uses Semantic Versioning (`MAJOR.MINOR.PATCH`) and controlled GitHub Releases triggered by version tags.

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

## Code Signing

Windows code signing is not configured in the repository by default. To enable Authenticode signing later:

- Store the signing certificate or Azure Trusted Signing / HSM credentials in protected GitHub Release environment secrets (never in pull request workflows).
- Configure `tauri.conf.json` or Tauri signing environment variables (`TAURI_SIGNING_*` / Windows `signtool` flags) only inside the protected `release.yml` workflow.

## Rollback

- **Before publishing:** Delete the draft release and delete the tag (`git push origin :refs/tags/vX.Y.Z`).
- **After publishing:** Mark the faulty release as deprecated or pre-release in GitHub Releases, document the issue in `CHANGELOG.md`, and issue a patch release (`vX.Y.(Z+1)`).
