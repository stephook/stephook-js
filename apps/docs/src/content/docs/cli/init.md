---
title: Set up a project
description: Install the SDK and write stephook.config.ts, then check what is set up.
sidebar:
  order: 0
---

## Start

```sh
npx stephook init
```

In a project with a `package.json`, it installs `@stephook/sdk` with the package manager your
lockfile names (pnpm, Yarn, Bun or npm). It writes `stephook.config.ts` if there is none, and keeps
one that exists. Then it prints the two lines that start the SDK, and where they go in the framework
it finds: Next.js, Nuxt, SvelteKit, Astro, Remix, React Router 7 or Vite.

It stops before it changes anything when your repository has uncommitted changes, or when there is no
git repository. That way your diff shows only what the setup added, and you can undo it. Commit or
stash your work first. To go on anyway, such as for a site that isn't kept in git, run
`npx stephook init --allow-dirty`. Once the SDK and the config are there, `init` changes nothing and
doesn't look.

Without a `package.json`, it prints the script tag to add to your pages instead.

It needs no account and writes no journey. Next, [save a draft and try it](/cli/drafts/) on your own
page, or [sign in and link your site](/cli/sign-in/) if your product team has one.

## Check what is set up

```sh
npx stephook doctor
```

Prints a line for each part: your Node and CLI versions, the SDK, the config and its site key,
whether you are signed in, your local drafts or what you pulled, and Playwright for tests. A `▲` is something you may
still need; a `✖` is broken and makes the command fail. It makes no network request
and never prints a token, so its output is safe to paste into an issue.

Run it from your site's folder. With no config file and no git repository there, it doesn't check your
source, and says so. In a project it warns about a placeholder site key, a key other than the linked one,
a `stephook.init` without a site key, and an option that `stephook.init` does not have.

Pass your site's address to also check that its `Content-Security-Policy` lets StepHook connect: `npx stephook doctor --url https://shop.example`.
That reads only the headers of the page at that address.

Add `--json` to print the same checks as a JSON array of `{ "status", "message" }` objects, one
for each check, with no colour and nothing else on stdout, for a script or an issue report:
`npx stephook doctor --json`. The exit code is the same as without it: 1 when a check failed.
