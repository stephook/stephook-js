# Contributing

The project is at an early stage: the packages are on npm as 0.x and may change. Please open an issue before you start
on a larger change. Questions and ideas belong in
[Discussions](https://github.com/stephook/stephook-js/discussions).

## Sign off your commits

Every commit needs a `Signed-off-by` line. It certifies the
[Developer Certificate of Origin](https://developercertificate.org): that you wrote the change, or
otherwise have the right to submit it under this project's license.

```sh
git commit -s
```

To sign off commits you have already made:

```sh
git rebase --signoff main
```

A check on each pull request fails if a commit is not signed off by its author or committer.
Dependabot's commits pass with the sign-off it adds itself.

## Before you open a pull request

```sh
pnpm install
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
pnpm check:pack
pnpm check:packages
pnpm test
```

A change to a published package also needs a changeset (`pnpm changeset`) and a docs change in the
same pull request (a page or sample in `apps/docs`). If no reader would notice the change, ask a
maintainer for the `no-docs-needed` label. See [RELEASING.md](RELEASING.md) for versions and
releases.

`pnpm check:packages` runs three gates on the built packages:

- **Package checks** (publint and Are the Types Wrong) catch broken `exports` and type resolution.
- **Size budget** (size-limit) fails if the SDK grows past its gzipped budget.
- **API report** (API Extractor) fails if the public API changed. The report is in each package's
  `etc/` folder. If the change is intended, run `pnpm build && pnpm update:api` and commit the
  updated report, so the change shows in review. The check ignores the order of union
  members and object properties, which TypeScript changes from one build to the next. A breaking change needs a major changeset.

## Conduct and security

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities as described
in the [security policy](SECURITY.md), not in a public issue.

## Running the browser tests in another engine

The SDK's browser tests run in Chromium. To run them in Firefox or WebKit:

```sh
pnpm --filter @stephook/sdk exec playwright install firefox
STEPHOOK_BROWSER=firefox pnpm --filter @stephook/sdk test
```
