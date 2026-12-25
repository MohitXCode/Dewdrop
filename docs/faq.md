# Frequently Asked Questions

## Does Dewdrop require an account or internet connection?

No. Dewdrop is 100% local-first and offline-first. There are no accounts, logins, cloud services, or background network requests.

## Where are my tasks stored?

On Windows, tasks and preferences are stored in `%APPDATA%\app.dewdrop.desktop\dewdrop.db`. See [Data Storage](./data-storage.md) for schema details.

## Why is it called Dewdrop?

Dewdrop is meant to feel like a single calm drop of morning clarity on your desktop—minimal, quiet, and lightweight.

## Does Dewdrop collect telemetry or crash reports?

No. Dewdrop collects zero analytics, metrics, or telemetry.

## Can I use Dewdrop on macOS or Linux?

Windows 10 and Windows 11 are the primary targets for the initial release. Cross-platform support for macOS and Linux is on the [Roadmap](./roadmap.md).

## What smart shortcuts work in Quick Capture and task composers? (v0.4.0 preview)

Alongside natural-language dates (`tomorrow`, `Friday at 5pm`, `every day`) and `#tags`, upcoming v0.4.0 supports priority shortcuts: `!high` / `!h` / `!1`, `!medium` / `!med` / `!m` / `!2`, `!low` / `!l` / `!3`, and `!none` / `!0` (escape literal text with `\!high`). Press `Tab` (or `ArrowUp`/`ArrowDown` then `Enter`) to accept a tag suggestion, or press `Enter` once to save immediately.
