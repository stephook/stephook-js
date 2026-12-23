---
title: Report a vulnerability
description: How to report a security problem in StepHook privately, what to include, and what happens next.
sidebar:
  order: 8
---

Please don't open a public issue, pull request or discussion for a security problem.

## How to report

Report it privately through GitHub:
[report a vulnerability](https://github.com/stephook/stephook-js/security/advisories/new). This
covers the SDK, the CLI, the protocol package and StepHook's hosted service.
If you can't use GitHub, email [security@stephook.com](mailto:security@stephook.com).

Include:

- what you found, and where (a package and version, or an address);
- how to reproduce it;
- what an attacker could do with it.

## What's in scope

- `@stephook/sdk`, `@stephook/protocol` and the `stephook` CLI.
- StepHook's hosted service: the dashboard, the site bundle and briefs, and event ingest.
- A way for a journey, a link or a bundle to act past a confirmation, run code, or change what a
  visitor sees: these break the core promises in the [security model](/security/model/).

Please test only against your own account and sites, and don't access other people's data, degrade
the service or use social engineering.

## What happens next

We confirm we received the report, work with you on the fix, and publish a GitHub security advisory
when it ships. We credit you in it unless you'd rather we didn't.

Fixes go into the latest release of each package.

## Planned

Response times and the terms that protect good-faith research will be published here with
StepHook's privacy policy.
