# Security policy

## Supported versions

Security fixes are provided for the latest stable release. Older releases do
not receive backports.
[View the latest release](https://github.com/casungo/bereal-gdpr-explorer-zip/releases/latest).

## Threat model

- The browser processes selected archives locally. Imported records stay in
  memory, and the service worker caches the application shell.
- The deployed Content Security Policy (CSP) restricts where scripts, network
  requests, and media can load from and blocks embedding the app in frames.
- Archive parsing limits compressed input size, ZIP entry count, and expanded
  size for individual entries, the full ZIP, and optional analytics data.
- URL sanitization allows only HTTP and HTTPS for external links taken from
  imported records.

## Report a vulnerability

Email the maintainer at [a.casnigo@gmail.com](mailto:a.casnigo@gmail.com).
Include the affected app version, browser and OS, the expected and observed
behavior, and the potential impact. If a sample is needed, use synthetic input.
Never attach a personal GDPR ZIP, private messages, credentials, or screenshots
containing personal information.

Keep the report private while the maintainer investigates. Coordinate public
disclosure with the maintainer after a fix is available.
