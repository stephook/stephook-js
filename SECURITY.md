# Security policy

## Report a vulnerability

Please don't open a public issue or pull request for a security problem.

Report it privately through GitHub:
[Report a vulnerability](https://github.com/stephook/stephook-js/security/advisories/new).
If you can't use GitHub, email security@stephook.com.

Include what you found, how to reproduce it and what an attacker could do with it.

## Supported versions

Fixes go into the latest release of each package (`@stephook/sdk`, `@stephook/protocol` and
`@stephook/cli`, which `stephook` runs). Packages are 0.x until 1.0, so upgrade to the latest to get
a fix.

## How we keep the supply chain safe

- Renovate proposes dependency updates every Monday, and every GitHub Action is pinned to a commit.
- CodeQL scans each pull request and `main`.
- The OpenSSF Scorecard runs every week and its badge is in the README.
- Property-based tests (fast-check) throw random input at the code that reads what others write: the
  journey validator, a link's arguments and the signature check.
- Packages are published from GitHub Actions with provenance. Each GitHub release has an SBOM and,
  within a day of the version being public on npm, the signed provenance (`.intoto.jsonl`).
