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
it finds: Next.js, Nuxt, SvelteKit, Astro, Remix, React Router 7 or Vite. For Next.js, Astro, SvelteKit,
Remix and React Router it also prints the route that serves your briefs, and where the file goes; for
others it names the helper to call from a server route.

Without a `package.json`, it prints the script tag to add to your pages instead.

It needs no account and writes no journey. Next, [save a draft and try it](/cli/drafts/) on your own
page, or [sign in and link your site](/cli/sign-in/) if your product team has one.

## Check what is set up

```sh
npx stephook doctor
```

Prints a line for each part: your Node and CLI versions, the SDK, the config and its site key,
whether you are signed in, your local drafts or what you pulled, and Playwright for tests. A `▲` is something you may
still need; a `✖` is broken and makes the command fail. It warns when a journey's start page is
under the path your site serves briefs on, so a brief would hide it. It makes no network request
and never prints a token, so its output is safe to paste into an issue.

Run it from your site's folder. With no config file and no git repository there, it doesn't check your
source for site keys, and says so.

Pass your site's address to also check that its `robots.txt` lets agents read your briefs and that
its `Content-Security-Policy` lets StepHook connect: `npx stephook doctor --url https://shop.example`.
That reads only your site's `robots.txt` and the headers of the page at that address.

Add `--json` to print the same checks as a JSON array of `{ "status", "message" }` objects, one
for each check, with no colour and nothing else on stdout, for a script or an issue report:
`npx stephook doctor --json`. The exit code is the same as without it: 1 when a check failed.
