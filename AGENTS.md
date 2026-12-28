# Hexman coding guide

Hexman is an Electron, TypeScript and React API client. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/architecture.md](docs/architecture.md) before changing the relevant subsystem.

- Keep UI strings, repository documentation and PR text in English. New source files use an Apache-2.0 SPDX header.
- Keep sidebar request tiles, numbered drafts and the Form, cURL and JSON views in sync. Preserve the tagline “From testers to testers”. Use theme tokens in `assets/base.css`.
- Preserve the main process trust boundary. Validate IPC senders and inputs, keep the renderer sandboxed and expose narrow operations in preload. Use test profiles and loopback demo servers.
- Keep sheet parsing and execution in `src/shared` consistent across desktop and CLI. Test MCP using local fixtures and keep running requests and sharing summaries under user control.
- Protect saved work. Requests persist on Save. If the stored format changes, update the schema, migration, backup and import tests together.
- Use synthetic fixtures. Exclude credentials, real collections and local user data from prompts, logs, commits and screenshots. See [CHATGPT.md](CHATGPT.md).
- Use Node 24 and `npm ci`. Run `npm run check` and `npm run test:e2e` for application changes. The desktop test needs a graphical session. Use `npm run test:e2e -- --screenshots` only to refresh the README images.
- Report what changed, checks actually run and any remaining risks. Leave publishing, merges and release tags to the maintainer unless explicitly requested.
