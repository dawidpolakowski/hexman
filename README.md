# <img src="src/renderer/src/assets/rune.png" width="36" alt=""> Hexman

[![CI](https://github.com/dawidpolakowski/Hexman/actions/workflows/ci.yml/badge.svg)](https://github.com/dawidpolakowski/Hexman/actions/workflows/ci.yml)

**From testers to testers.** Hexman is an open-source desktop client for testing REST and GraphQL APIs. Write requests as forms, cURL commands or JSON, run multi-step tests and inspect response times and assertions.

[Website](https://dawidpolakowski.github.io/hexman/) · [What's new](https://dawidpolakowski.github.io/hexman/#new) · [Quick start](#getting-started) · [Request sheets](#run-a-request-sheet) · [QA roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Get help](SUPPORT.md) · [ChatGPT guide](CHATGPT.md) · [Apache 2.0](LICENSE)

![Hexman: requests as tiles, environments, response viewer](docs/screenshot.png)

## What makes it different

- **One file for an API flow.** Write a shared header, chain requests, check JSON and pass response values to later steps. Run the same file on the desktop or in CI with JSON and JUnit reports.
- **Optional AI link.** A local MCP client can [propose a sheet](CHATGPT.md#use-hexman-with-a-local-ai-client). Review and run it yourself, then decide whether to share a summary.
- **Request tiles.** Every request is a tile in the sidebar. A new request gets a numbered name (`Request 3`) right away and sits at the bottom while it's unsaved. Once you save it, it gets a frame and moves up into its folder.
- **One request, three languages.** Edit a request as a **form**, as a **cURL** command or as a **JSON** document. All three stay in sync, and every edit flows back into the request. If you paste a `curl …` command into the URL field, Hexman imports the whole request.
- **Suites, like JMeter.** A suite has a thread group (threads, ramp-up, loops) that runs a chain of saved requests. Each step can assert on status, response time and body content, and **extract** values (JSON path, header or regex) into variables for the next steps, e.g. the token from Login. The summary report shows avg/min/max/P90 and error % per step, plus the latest 50 failed samples and their failure reasons. Each run keeps its starting requests, environment and network settings.
- **Environments.** Use `{{baseUrl}}`, `{{token}}` and other variables per environment, switched in the top bar. Built-in dynamic values: `{{$uuid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`. The URL field shows a preview of the resolved address.
- **Header suggestions.** The **+** next to Headers lists the headers your saved requests already use (most used first), then common ones. You can filter the list, or type `Name: value` and press Enter.
- **Folders.** Group saved requests into folders. Drag tiles between folders or pick a folder in the editor.
- **Collections as files.** Connect a collections folder and every saved request becomes a plain JSON file, one directory per folder. Share a collection by copying its directory, or keep the whole folder in git.

| cURL view                                                            | Suite report                                                      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![The request as an editable cURL command](docs/screenshot-curl.png) | ![A suite run with its summary report](docs/screenshot-suite.png) |

![Header suggestions from saved requests](docs/screenshot-headers.png)

## Getting started

Install Git and Node.js 24 with npm. To run Hexman from source, use the following commands. Ongoing work lives on the `develop` branch.

```sh
git clone https://github.com/dawidpolakowski/Hexman.git
cd Hexman
npm ci
npm run dev
```

### Run a request sheet

Start `npm run demo` in another terminal. Open **Request sheet** in the sidebar and click **Run all** (Ctrl+Enter or Cmd+Enter). The built-in [quickstart.http](examples/quickstart.http) checks the service, creates a test user and looks it up by the returned ID. Expand a result to see the response body and headers. Change the expected name to see a failed check on a successful HTTP response.

![Three linked requests with an expanded result](docs/screenshot-sheet.png)

**Save as** (Ctrl+S or Cmd+S) writes a plain `.http` file. **Open** loads one. The editor keeps a draft while you switch views. Save your work before closing Hexman. Sheets live separately from workspace exports and collections.

- Start with `@name = value` variables and shared headers, one per line. Variables resolve in order and can override the selected environment. Every request inherits shared headers. Review all destinations before using a shared credential.
- Begin each step with `### Title`. Before the method, use `# @expect 201` for an exact status or a family like `2xx` (the default). Redirects are followed unless the step expects a 3xx status. A sheet can contain up to 100 steps.
- Use `# @assert $.name = Ada Lovelace` to compare the text of a JSON value. Capture a value with `# @capture userId = $.id` and use `{{userId}}` in later steps. Captures last for one run. They cannot change a later request's origin.
- Write a method and absolute HTTP(S) URL. Local headers on following lines override shared headers by name. Put `#` before a header to leave it out. Leave a blank line before a body. Substitution inserts literal text, so check URL encoding and JSON quoting.
- **Stop on first failure** is enabled by default. Disable it for independent tests. **Stop** cancels the active request and skips remaining steps. Requests already processed by the server can have lasting effects.

### Run the same file in CI

With Node 24, `npm ci` and the demo server running, use the following commands from a source checkout.

```sh
npm run build
npm run --silent sheet -- examples/quickstart.http --check
npm run --silent sheet -- examples/quickstart.http --junit results.xml
```

The first command builds both entry points. **--check** validates the sheet and variable references without sending requests. Actual capture values are available only during execution. **--junit** requires a new file path. Use **--env-file .env.local** for simple `name=value` lines and **--continue** to run past failures. The CLI uses default network settings and does not load the desktop profile.

The CLI prints JSON with source lines, status codes, pass flags and timings. Exit codes are 0 for success, 1 for failed checks or requests, 2 for input or file errors and 130 for interruption. JSON and JUnit results omit URLs, titles, headers and bodies. Review diagnostics before posting them publicly.

### Try a local request

1. In a second terminal in the same directory, run `npm run demo`. Keep port 4010 available.
2. Click **Import**, choose [examples/quickstart.json](examples/quickstart.json) and review the preview. Importing the sample again replaces items with matching IDs.
3. Open **Local health check** and click **Send**. The loopback server returns HTTP 200 and `{"status":"healthy"}`.
4. Open **Local smoke test** and click **Run**. Expect one sample and zero errors. Stop the demo server with Ctrl+C.

### Workspace controls

**Focus** hides the sidebar and keeps the environment picker available. **Exit focus** restores the sidebar. Hexman remembers the theme and focus preference locally. Confirm a deletion or press Escape to keep the item.

| Action           | Windows and Linux | macOS       |
| ---------------- | ----------------- | ----------- |
| Save request     | Ctrl+S            | Cmd+S       |
| Send from editor | Ctrl+Enter        | Cmd+Enter   |
| Toggle focus     | Ctrl+Shift+F      | Cmd+Shift+F |

Enter in the URL field sends a request. During a request, **Send** turns into **Cancel**.

![Light theme with focus mode](docs/screenshot-focus.png)

## Reference

### Request as JSON

```json
{
  "name": "Create user",
  "method": "POST",
  "url": "{{baseUrl}}/api/users",
  "headers": { "Content-Type": "application/json" },
  "body": { "name": "Grace Hopper", "role": "tester" }
}
```

`body` can be a JSON value or a string. A GraphQL request uses `query` (and optional `variables`) instead of `body`. Unknown fields are rejected, so a typo like `"header"` doesn't get silently ignored.

### cURL support

Supported options: `-X`, `-H`, `-d`/`--data`/`--data-raw`/`--data-binary`/`--data-urlencode`, `--json`, `-u`, `-A`, `-e`, `-b`, `-G`, `-I`, and `--url`. Both bash-style copies and Windows `cmd` copies (`^` escapes) work, so Chrome's _Copy as cURL_ output can be pasted directly. Options that don't change the request itself, such as `-s`, `-L`, `-k` and `--compressed`, are ignored (TLS verification is a global setting, see below). Multipart forms (`-F`), uploads (`-T`) and `@file` bodies are not supported yet.

### Redirects

Hexman follows up to 20 redirects. When a redirect leads to another origin, the headers you set (such as `Authorization` or `X-Api-Key`) are not sent there. Only `Content-Type` stays when the body is sent again.

### Suite assertions

| Field         | Examples                                         |
| ------------- | ------------------------------------------------ |
| Status        | `2xx`, `200`, `200, 201`, `200-299`; empty = any |
| Max ms        | `500`: fails when the response is slower         |
| Body contains | any text the response body must include          |

Suites run against the active environment. A request that is missing or can't be resolved (for example, an undefined variable) is reported as a failed sample instead of being sent.

### Extractors

**+ Extract variable** under a step saves a value from its response as `{{name}}` for the steps after it. Every thread keeps its own variables across steps and loops, like a JMeter thread, and an extracted variable overrides an environment variable with the same name.

| Source | Expression                                                        | Example                       |
| ------ | ----------------------------------------------------------------- | ----------------------------- |
| JSON   | path with `.key`, `[0]`, `[-1]`, `['key with spaces']`, `.length` | `$.data.token`                |
| Header | header name, any case                                             | `Location`                    |
| Regex  | first capture group, or the whole match                           | `name="csrf" value="([^"]+)"` |

If an extractor finds nothing, the sample fails with the reason (`Extract token: $.token not found`). The report lists the latest value of every extracted variable.

### Settings

**Settings** (bottom of the sidebar) apply to every request and suite sample:

- **Timeout**: 1 s to 10 min, 30 s by default.
- **Verify TLS certificates**: turn it off for test servers with self-signed or expired certificates, like `curl -k`. When a request fails on a certificate, the error says so.
- **Proxy**: an `http://user:pass@host:port` URL. When it is empty, Hexman uses `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` from the environment if they are set, and connects directly otherwise.

### Where data lives

Saved requests, folders, suites and environments are stored locally in the app's user-data folder, unencrypted. Unsaved drafts live only in memory.

The stored data carries a schema version. When an update changes its shape, Hexman first keeps a copy of the old data, then upgrades it, and offers to save that copy as a file. If the data was written by a newer Hexman, the app refuses to open it instead of overwriting it, and lets you save a copy.

### Collections folder

In **Settings → Collections folder**, pick a folder (an empty one is best). From then on, Hexman keeps your saved work there as plain JSON files:

```
collections/
  hexman-collections.json        marks the folder
  Users/                         one directory per sidebar folder ("collection")
    collection.json
    Get user.request.json        one file per saved request
    Create user.request.json
  Viewer.request.json            requests outside any folder
  _suites/Smoke.suite.json
  _environments/Local.env.json
```

- **Share a collection** by copying its directory into a colleague's collections folder, or keep the whole folder in git. A copied collection gets its own ids, so copying the same one twice gives two independent collections.
- **Changes made outside Hexman** (a copied directory, a `git pull`, a hand-written `.request.json`) show up when you come back to the Hexman window, or when you press **Reload**. Renaming a file or directory renames the item.
- Hexman writes a file when you save a request (suites and environments as you edit them). It only deletes files it created or read itself, so unrelated files and files it can't parse are left alone. Files it skips are listed in a notice.
- Unsaved drafts and folder expand/collapse state stay inside Hexman. **Disconnect** stops syncing and keeps both your items and the files.
- Environments are files too: keep secrets out of a folder you share.

### Export and import

**Export** (bottom of the sidebar) writes your saved requests, folders, suites and environments to one JSON file. Use it as a backup, to move to another machine or to hand a collection to a colleague. Unsaved drafts and unsaved edits are not included. Environments are exported as they are, so remove secrets before you share a file.

**Import** reads such a file (or a backup copy saved by Hexman) and shows what it will add before anything changes. Items that already exist, matched by id, are replaced by the imported version; everything else is added.

## Development

| Command                              | What it does                                                   |
| ------------------------------------ | -------------------------------------------------------------- |
| `npm run dev`                        | Run the app with hot reload                                    |
| `npm test`                           | Unit tests (Vitest)                                            |
| `npm run test:e2e`                   | Build and test Electron with a temporary profile and local API |
| `npm run typecheck` / `npm run lint` | Static checks                                                  |
| `npm run test:e2e -- --screenshots`  | Refresh the README screenshots using demo data                 |
| `npm run check`                      | Lint, formatting, types, unit tests and production build       |
| `npm run benchmark:report`           | Time a synthetic report workload                               |
| `npm run icons`                      | Regenerate the desktop icons on macOS                          |
| `npm run site`                       | Build the project site with the changelog into `out/site`      |
| `npm run build:win`                  | Build a Windows installer                                      |

## Contributing

We welcome contributions! Please read our [Contributing Guidelines](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

To report a security vulnerability, please see [SECURITY.md](SECURITY.md) rather than opening a public issue.

## License

This project is licensed under the Apache License 2.0. See the [LICENSE](LICENSE) file for details.
