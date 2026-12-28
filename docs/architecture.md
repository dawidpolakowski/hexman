# Hexman architecture

## Sending a request

1. The editor in `src/renderer/src/components` updates the request model. `formats.ts` converts cURL and JSON. A parse error keeps invalid source in the editor and disables sending.
2. `App.tsx` resolves environment variables and builds a request using `model.ts`. `src/preload/index.ts` exposes typed operations through the context bridge.
3. `src/main/index.ts` checks the sender. `src/main/http.ts` sends HTTP or HTTPS using undici, manages cancellation and returns timing, size and response data. The displayed body is capped at two million characters after download.
4. `ResponseView.tsx` formats JSON and renders response text. Unrelated editor changes reuse the last rendered response.

## Request sheets and AI

`src/shared/sheet.ts` parses the file. `sheetRunner.ts` preflights every step, copies the starting variables, runs requests sequentially and checks responses. The desktop injects an IPC sender and the CLI injects the same HTTP implementation directly. Both use the same status, JSON path and substitution helpers. The CLI is built alongside the main process in `out/main/cli.js`. Tests exercise the actual CLI against a sheet saved by Electron.

`src/main/ai.ts` is loaded on demand. It binds an authenticated HTTP endpoint to loopback on a random port. The main process checks Host, path, Origin and bearer token before dispatch to the MCP SDK. One pending proposal is allowed. The renderer reviews drafts and explicitly opts in to sharing a schema-limited summary. The session closes on disconnect, renderer reload, crash or window close. See [the client guide](../CHATGPT.md).

## Running a suite

`useSuiteRuns.ts` captures the resolver and network configuration when a run starts. `suite.ts` runs steps in order within each thread. Extractors in `extract.ts` update variables scoped to that thread. Subsequent runs pick up changes made during the previous run.

`report.ts` counts durations by millisecond for each step and overall. Each snapshot sorts distinct durations and finds the first bucket containing the nearest rank for P90. The report holds the latest extracted value per step and variable and details of the last 50 failed samples. All failures count toward the error rate. Memory for timings grows with the number of distinct durations. Run `npm run benchmark:report` to measure aggregation separately from networking and rendering.

## Saving and sharing

- Request edits live in memory until Save. A snapshot of the last saved version drives exports and collection writes. Folders, environments and suites autosave.
- `workspace.ts` handles schema versions, backups and imports. The startup check runs before the React app mounts. Cover upgrades, older exports and rejection of newer data in tests.
- `useCollections.ts` schedules writes and rescans. The main process holds the user-selected root in `collectionsService.ts`. `collections.ts` translates between JSON files and workspace records.
- Theme and focus are local preferences. Workspace exports contain environment values and can include secrets.

## Desktop assets

The silver mark uses the [runic H, U+16BA](https://www.unicode.org/charts/PDF/U16A0.pdf). The artwork was generated for Hexman with AI. The transparent master is `build/icon.png`. On macOS, `npm run icons` uses sips and iconutil to regenerate the ICNS, ICO, Linux PNG and the smaller header image. Other platforms can build using the committed files.
