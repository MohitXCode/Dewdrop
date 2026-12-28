# ADR-0003: Optional Future Data Encryption Architecture (Proposal)

- **Status:** Proposed (Design Only — Not Implemented)
- **Date:** 2026-12-28
- **Phase:** 38H.2

## Context

Dewdrop stores local user data (`dewdrop.db`, `backgrounds/`, `backups/`) in plaintext inside `%APPDATA%\app.dewdrop.desktop\`, relying on Windows NTFS user-profile permissions and host full-disk encryption (e.g., BitLocker). Some users on shared machines or those exporting backups for cloud/USB storage may want optional application-level encryption without breaking Dewdrop's offline-first, zero-account architecture.

## Options Evaluated

### 1. Local Database Encryption at Rest

- **SQLCipher (`rusqlite` with `bundled-sqlcipher`):**
  - Transparent AES-256-CBC page-level encryption for `dewdrop.db` (`PRAGMA key`).
  - **Key Storage on Windows:** Wrap a random 256-bit Database Encryption Key (DEK) using **Windows DPAPI** (`CryptProtectData` / `windows` crate) or Windows Credential Manager for seamless unlock under the current Windows user, with an optional user passphrase via **Argon2id** (`argon2` crate) for lock-screen/shared-account protection.
  - **Migration & Recovery:** Existing plaintext `dewdrop.db` can be migrated in-place or via `sqlcipher_export()` into an encrypted database with atomic swap and a pre-migration recovery check.
  - **Performance Overhead:** Typically ~5–15% on SQLite I/O; negligible for Dewdrop's dataset sizes (100–25,000 tasks) when `WAL` and existing indexes (`idx_tasks_list_position`) are preserved.

### 2. Password-Protected Backup Exports (`.dewbackup` / Encrypted JSON)

- **Envelope Format:** Versioned JSON envelope (`schemaVersion: 2`, `encrypted: true`, `kdf: "argon2id"`, `cipher: "chacha20poly1305"` or `"aes-256-gcm"`) using established RustCrypto crates (`argon2`, `chacha20poly1305` or `aes-gcm`, `rand_core::OsRng`), never custom cryptography.
- **Cross-Device Portability:** Unlike DPAPI (which is tied to a Windows user/machine), passphrase-derived encrypted backups are portable across Windows, macOS, and Linux.
- **UX & Recovery:** Prompt for passphrase on export/import; clearly warn users that forgotten passphrases cannot be recovered (zero-account design). Keep plaintext JSON/Markdown export available as an explicit choice.

## Recommendation

Adopt a **two-phase, opt-in** roadmap when product priority warrants implementation:

1. **Phase A (Low Risk, High Portability):** Add optional passphrase-encrypted backup exports (`argon2` + `chacha20poly1305` / `aes-gcm`) while preserving plaintext JSON/Markdown compatibility.
2. **Phase B (Opt-In Local At-Rest Encryption):** Add optional `bundled-sqlcipher` encryption for `dewdrop.db` with Windows DPAPI key wrapping (and optional passphrase lock), leaving plaintext mode as the default for zero-friction upgrades unless opted in.

## Non-Goals (Phase 38H.2)

- No cryptographic dependencies, SQLCipher builds, or key storage changes are introduced in Phase 38H.2.
