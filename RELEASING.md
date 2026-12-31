# Releasing

## Versions

All packages follow [semantic versioning](https://semver.org).

- **0.x (now).** The API is a preview and may change. While the major version is 0, a breaking
  change bumps the minor version and anything else bumps the patch version. Every breaking change
  is in the changelog and has an upgrade note.
- **1.0.** We release 1.0 with a written API stability promise. From then on a breaking change
  needs a major version.

A package's public API is what its `package.json` `exports` expose. The API report in each
package's `etc/` folder shows any change to it in review. CI also fails a pull request whose report
loses a line (a removed export or a changed signature) unless its changeset bumps that package
enough: minor while it is 0.x, major after. While a package is 0.x it also fails a changeset that
bumps it to a major version, so 1.0 is never released by accident.

## Changesets

Every pull request that changes a published package adds a changeset:

```sh
pnpm changeset
```

Pick the packages and the bump, then write the entry the way a user of the package should read it
in the changelog. A pull request that needs no release (tests, docs, tooling) adds an empty
changeset with `pnpm changeset --empty`. A check on each pull request fails without one.

## The CLI is two packages

`@stephook/cli` holds the code. `stephook` only runs it, so `npx stephook` works. Changesets releases
both together at one version (`fixed` in `.changeset/config.json`), and `stephook` depends on exactly
that version. Name `@stephook/cli` in a changeset for the CLI, so the entry lands in its changelog.

## Release pull request

When changesets land on `main`, a bot opens or updates a pull request called "Version packages".
It bumps versions and writes each package's `CHANGELOG.md`. Merging it publishes every changed
package to npm and creates a GitHub release for each, with the changelog entry as its notes.

### One package on its own

To release one package and leave the other changesets for later, open a pull request by hand whose
title starts with "Version packages". In it, raise that package's version, move its changesets into
its `CHANGELOG.md`, and add an empty changeset. Only do this for a package that depends on no
unreleased change in another. Its merge publishes every version that isn't on npm yet, so no other
version may change. The docs go to production only with a release of the SDK or the CLI.

## Publishing

Before anything is published, `scripts/check-keys.mjs` fetches the global flag StepHook serves and
checks it with the keys in the SDK that is about to go out. If StepHook signs the flag and the SDK
can't check it, the release stops: the SDK would be published without an error and use nothing
StepHook serves. Set the repository variable `STEPHOOK_CANARY_SITE` to a site key of StepHook's own
to check that site's bundle the same way. While StepHook signs nothing, the check passes.

Publishing runs in GitHub Actions through
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers), with no stored npm token.

### One-time setup (maintainers)

1. In the repository's Settings, under Actions, General, tick "Allow GitHub Actions to create and
   approve pull requests". The release workflow needs it to open the "Version packages" PR.
2. Own the `@stephook` scope on npmjs.com.
3. Bootstrap the packages. npm only lets you add a trusted publisher to a package that already
   exists, so publish an empty `0.0.0` placeholder of each once. A new package needs this too, on
   the day of its first release: npm drops a trusted publisher that hasn't published within 48 hours.
   1. Create a short-lived granular access token on npmjs.com with read and write access to the
      `@stephook` scope, or run `npm login`.
   2. Run `node scripts/publish-placeholder.mjs` to see what would be published, then
      `node scripts/publish-placeholder.mjs --publish`. It leaves out the packages npm already has.
   3. For each package, open its settings on npmjs.com, choose "Trusted publisher", pick GitHub
      Actions and enter the organization `stephook`, the repository `stephook-js`, the
      workflow file `release.yml` and the environment `production`. The publish job runs in that
      GitHub environment, so npm refuses a publish from anywhere else. Leave the permission on
      **npm stage publish**: the workflow stages a version, it never publishes one on its own. Or
      run `npm trust github <package> --repo stephook/stephook-js --file release.yml --env production --allow-stage-publish`.
   4. Revoke the token. From then on every release goes through the workflow.
4. Keep `NPM_TOKEN` out of the repository's secrets. The workflow has no use for one.

Every published version carries a provenance attestation that links it to the commit and
workflow that built it. npmjs.com shows it as a badge on the package page.

## Before a release: can agents still set it up?

Coding agents set StepHook up for many developers. When a release changes the CLI, the MCP server or
the setup guide, run [`scripts/agent-setup`](scripts/agent-setup/README.md) on the new build and on
what npm has now, and compare the two. It uses a model, so a maintainer starts it by hand.

## Approving a release

The release workflow only stages a new version (`stagedPublishing` in `.changeset/config.json`).
npm holds it until a maintainer approves it with two-factor authentication, so a compromised
workflow can't put a version on the registry alone.

1. Merge the "Version packages" pull request. The release workflow stages each changed package.
   Never merge it while an earlier version still waits for approval: npm refuses to stage a version
   twice, and the packages that depend on it are then left out. Approve the earlier ones first, or give
   each of those packages a new version.
2. On npmjs.com open your account menu, then **Staged Packages**, and review each version.
3. Click **Add to batch** on each version (one version per package), then **Approve**, and complete the
   one 2FA prompt. Or run
   `npm stage approve <stage-id>` from a terminal. Approve `@stephook/cli` before `stephook`, or
   together: until it is public, `npx stephook` can't install it.

If a stage fails (for example because the trusted publisher was wrong), fix it and run the
**Release** workflow by hand from `main` (Actions, Release, Run workflow). It stages whatever is
not on npm yet.

The version is public only after step 3. The GitHub release and its SBOM are created when the
version is staged, a little before it is public.

npm's signed provenance is public only after step 3 too, so **Release provenance**
(`release-provenance.yml`) looks for it every day and attaches it to the GitHub release as
`<package>-<version>.intoto.jsonl`. It first checks that the provenance is about the file npm serves
and that this repository's release workflow built it. Run the workflow by hand to have it at once.
