# Changelog

All notable changes to Hexman. Versions follow [semantic versioning](https://semver.org/).

## Unreleased

### Changed

- Plain HTTP requests go through a proxy the standard way instead of a tunnel, which more corporate proxies accept. HTTPS still uses a tunnel.
- Upgrade Electron to 45, undici to 8 and electron-vite to 6.

## 0.3.0 - 2026-12-28

Run multi-step API tests from one `.http` file on the desktop and in CI, and share collections as plain files.

### Added

- A request sheet with shared headers, sequential execution, JSON assertions, captures and per-step results.
- A command-line runner with preflight validation, JSON output and optional JUnit XML reports.
- An opt-in local MCP endpoint for reviewed AI proposals and manually shared summaries.
- A static project site, a three-step local example and a QA roadmap. Every merge to `main` publishes the site with this changelog.
- Light and dark themes, a persistent Focus mode, keyboard controls and confirmation before deleting workspace items.
- Silver rune icons for macOS, Windows and Linux, a local demo workspace and contributor guides.
- **Collections folder**: connect a folder in Settings and Hexman keeps saved requests, suites and environments there as plain JSON files, one directory per collection. Share a collection by copying its directory (or use git); outside changes show up when the window regains focus. Writes are atomic, and Hexman never deletes files it didn't create or read.
- **Extractors** in suites: save a value from a step's response (JSON path, header or regex) as `{{variable}}` for the following steps. Variables are per thread; the report shows the latest extracted values.

### Fixed

- Request sheets accept `###Title` without a space, skip commented-out headers and report checks written outside a request.
- Captured long numeric ids keep every digit, and `# @expect 302` sees the redirect itself.

### Security

- A redirect to another origin no longer receives the headers you set, such as `X-Api-Key`.

### Changed

- Calculate exact suite statistics incrementally, retain the latest 50 failure details and reuse unchanged response views.
- Keep requests, environment and network settings stable for each suite run.
- Upgrade Electron to 42 and make documentation screenshot updates opt-in.
- Stored data schema 2 (suite steps carry extractors). Older versions refuse to open it instead of dropping extractors.

## 0.2.0 - 2026-10-29

Safe to hand to other testers: your data survives updates, can leave the app, and the app works behind corporate networks.

### Added

- **Export / Import** of the workspace (saved requests, folders, suites, environments) as one JSON file. Import shows what it adds or replaces before changing anything.
- **Settings**: request timeout, TLS verification on/off (for self-signed test servers), and a proxy (explicit URL, or `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` from the environment).
- **Cancel** a running request: Send turns into Cancel while it runs.
- Certificate errors explain how to allow self-signed certificates.
- CI on every push and PR: lint, formatting, types, unit tests and the end-to-end run on Windows.

### Changed

- Stored data has a schema version. Upgrades back up the old data first, and data from a newer Hexman is never overwritten.
- Requests are sent with undici, so proxies and TLS options are supported.

### Security

- The renderer is sandboxed, with context isolation. It sees only a narrow `window.api`, and IPC answers only the app's own page.
- Navigation away from the app is blocked, only web and mail links open externally, and all browser permissions are denied.
- macOS builds no longer declare camera, microphone, Documents or Downloads access.

## 0.1.0 - 2026-10-22

First working version: request tiles and folders, Form / cURL / JSON views, header suggestions, environments with `{{variables}}`, and JMeter-style suites with assertions and a summary report.
