# Contributing to BeReal GDPR Explorer

## Local setup

Use Node.js 22 and the pnpm version pinned in [package.json](package.json).

```bash
pnpm i
pnpm dev
```

Open http://localhost:4321.

## Verification

Install Chromium once with `pnpm exec playwright install chromium`. On Linux,
add `--with-deps` if system libraries are missing. Run these checks before
opening a pull request.

```bash
pnpm format:check
pnpm test
pnpm test:browser
pnpm check
pnpm build
pnpm verify:seo
```

## Privacy and parser fixtures

Keep archive processing in the browser. Do not add telemetry or upload
archives, imported records, or generated files. Never commit a real GDPR export
or include one in an issue or pull request.

Add parser regressions to [zip-parser.test.ts](src/lib/zip-parser.test.ts). Use
the existing `makeArchive` fixture builder with the smallest set of synthetic
JSON records, paths, and media bytes that reproduces the behavior. Preserve the
relevant structure and invent every value, including names, IDs, timestamps,
and message text. Assert the parsed result or the expected error or warning.

For import compatibility issues, share the reviewed JSON from **Copy report**
in the app's **Import compatibility** panel. Report vulnerabilities privately
using the [security policy](SECURITY.md).
