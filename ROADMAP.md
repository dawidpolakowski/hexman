# Hexman for QA teams

A tester should be able to reproduce a bug, send a teammate a small reviewable test and run it in CI without rewriting the scenario. That is the first workflow to evaluate when deciding whether to move a project from Postman or Bruno.

## Try on the development branch

Run [the local example](README.md#run-a-request-sheet). Change the final expected name and run it again. The desktop should show a failed check even though the server returned HTTP 200. Run the saved file with the CLI. The report should flag the same source line. Put the file in Git and ask a teammate to reproduce it on a fresh checkout.

Use suites for repeated runs and percentile reports. Use the optional local AI link to draft a sheet with synthetic data. The person running the test reviews the destinations and decides what to share.

## Proposed priorities

These are candidates for future releases. Each has a test a QA team can run before adopting it.

| Priority                   | User need                                                                                                                         | Acceptance test                                                                                                                                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Migrate a collection    | Import Postman collection JSON and Bruno folders with a preview. Keep originals intact.                                           | Import a published fixture for each format. Compare methods, resolved paths, headers, bodies and checks against a local recording server. Flag every unsupported script, auth mode and assertion before saving. Never execute imported scripts. |
| 2. Share tests safely      | Separate shared settings from machine-local secrets. Add OS credential storage, masked previews and explicit CI secret injection. | Seed a synthetic secret. Verify that Git files, exports, diagnostics, JUnit and MCP summaries contain no copy. A missing credential blocks sending.                                                                                             |
| 3. Diagnose regressions    | Add JSON Schema validation, typed comparisons, data-driven cases and a filtered response diff.                                    | Run a fixture with a missing field, wrong type and unexpected value. Desktop and CLI identify the same failing case, line and JSON path without revealing private values.                                                                       |
| 4. Run on a clean CI agent | Distribute a standalone CLI and version the sheet format. Add a migration guide and examples for CI providers.                    | A clean agent without Electron runs the fixture pack and generates equivalent JSON and JUnit results across Linux, macOS and Windows.                                                                                                           |

## How to decide what ships next

Pilot with five testers using synthetic data. Target four independent completions of the local example in under five minutes after installation. Measure time to reproduce a failed check on another machine, count manual edits after import and record any difference between desktop and CI verdicts. Treat a silently skipped check or leaked secret as a release blocker. These are targets for evaluation, not measured results.

For a fair comparison, record tool versions, machine, setup time and the same test inputs for each trial. Publish the fixture and procedure with any comparison. Use voluntary notes instead of collecting workspace telemetry.

[Share a sanitized workflow](https://github.com/dawidpolakowski/hexman/issues) with your setup, the step that cost the most time and how you recognized the failure. Report vulnerabilities through [the security policy](SECURITY.md).
