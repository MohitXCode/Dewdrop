# Security Policy

## Supported Versions

Dewdrop is currently in public pre-release (`0.4.0`). Security updates apply to the latest `0.4.x` release (`0.4.0`) and to the `main` branch.

| Version                  | Supported |
| ------------------------ | --------- |
| `0.4.0` (latest release) | Yes       |
| `main` (in development)  | Yes       |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report vulnerabilities privately through **GitHub Security Advisories**:

- <https://github.com/MohitXCode/Dewdrop/security/advisories/new>

Include as much detail as possible:

- Affected component or version
- Steps to reproduce the issue
- Potential impact and any suggested remediation

We will review reports as maintainer capacity allows and coordinate disclosure before any public advisory is published.

## Responsible Disclosure

- Give maintainers reasonable time to investigate and prepare a fix before disclosing details publicly.
- Do not test vulnerabilities against other users' devices or infrastructure.

## Security Scope & Architecture

- **Local-first design:** Dewdrop runs completely offline with no accounts, remote APIs, or telemetry.
- **IPC boundary:** The WebView cannot execute raw SQL. All persistence goes through typed Tauri commands backed by parameterized `rusqlite` queries in Rust.
- **Least-privilege capabilities:** Permissions granted to the frontend window are explicitly scoped in [src-tauri/capabilities/default.json](./src-tauri/capabilities/default.json).
- **Content Security Policy:** Configured in [src-tauri/tauri.conf.json](./src-tauri/tauri.conf.json) to restrict script and resource loading to `'self'`.
- **Dependency security:** Dependabot monitors npm, Cargo, and GitHub Actions dependencies on a scheduled basis.
