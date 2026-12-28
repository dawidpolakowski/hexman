# Contributing to Hexman

Thanks for your interest in contributing! Hexman is an open-source, Electron-based API testing tool, and contributions of all kinds are welcome — bug reports, feature ideas, documentation, and code.

## Before you start

This project is licensed under the [Apache License 2.0](LICENSE). By submitting a contribution, you agree that it will be licensed under the same terms (see [Developer Certificate of Origin](#developer-certificate-of-origin) below).

All participants are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Local development

Use Node.js 24 with npm. Clone your fork and add the upstream repository as a remote. For changes to ongoing work such as suites and collections, base your branch on upstream `develop`.

```sh
git remote add upstream https://github.com/dawidpolakowski/hexman.git
git fetch upstream
git switch -c my-change upstream/develop
npm ci
npm run dev
```

The [architecture guide](docs/architecture.md) maps requests, suite runs and persistence to source files. Try the [demo](README.md#getting-started) before changing a workflow. Small first contributions include a request parser regression test, an improvement to a keyboard interaction or a clearer example.

### Before submitting

- Run `npm run check`. For a focused test, try `npm test -- src/renderer/src/suite.test.ts`.
- Run `npm run test:e2e` in a graphical session. It starts Electron with a temporary profile and a local API. Use `npm run test:e2e -- --screenshots` when updating the README images.
- Test UI changes in both themes, with the keyboard and at the minimum window size. Describe any checks you could not run.
- Use synthetic data in examples, screenshots and bug reports. Review [CHATGPT.md](CHATGPT.md) if using an AI assistant. Review generated changes and confirm you can contribute them under the project license.

## Project site

Open [docs/index.html](docs/index.html) directly in a browser. The page uses relative assets and needs no build. Keep the rendered HTTP example in sync with [quickstart.http](examples/quickstart.http). Verify the gallery, keyboard controls and mobile layout. Use synthetic data for screenshots.

A repository administrator can select **Settings → Pages → Deploy from a branch → develop → /docs → Save** once. The site then follows the development branch. Review all files in `docs/` as public content. See [GitHub Pages configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Reporting bugs

Open a [GitHub Issue](https://github.com/dawidpolakowski/hexman/issues) using the bug report template. Include:

- Steps to reproduce
- Expected vs. actual behavior
- Your OS and Hexman version
- Screenshots or logs if relevant

For security vulnerabilities, do **not** open a public issue — see [SECURITY.md](SECURITY.md).

## Suggesting features

Open a [GitHub Issue](https://github.com/dawidpolakowski/hexman/issues) using the feature request template. Describe the problem you're trying to solve, not just the solution — it makes it easier to evaluate alternatives.

## Submitting changes

1. Fork the repository and create a branch from the intended target.
2. Make your changes, keeping commits focused and descriptive.
3. Open a pull request against the branch you started from. Use `main` for fixes to the released line and `develop` for the ongoing development line.
4. Link the related issue, if any.

Small, incremental pull requests are easier to review than large ones. If you're planning a large change, open an issue first to discuss the approach.

## License headers

New source files should carry an SPDX license identifier at the top, matching the project license:

```
// SPDX-License-Identifier: Apache-2.0
```

Use the comment syntax appropriate to the file type.

## Developer Certificate of Origin

By contributing, you certify that you wrote the contribution yourself, or otherwise have the right to submit it under the project's license (Apache License 2.0), as described in the [Developer Certificate of Origin](https://developercertificate.org/).
