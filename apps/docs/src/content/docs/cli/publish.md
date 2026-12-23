---
title: Publish, roll back and switch off
description: Publish the draft, go back to an earlier version, or switch a journey off from a script or a terminal.
sidebar:
  order: 6
---

Journeys, catalogs and briefs are written in the StepHook dashboard. These three commands change
which of them your site serves, from a script or during an incident. None reads a journey from your
repository.

## The token

All three take a site token with the scope `publish` in `STEPHOOK_TOKEN`. An admin makes one in the
dashboard, under the site's settings. A sign-in from `stephook login` can't publish, roll back or
switch anything off, whatever your role.

The commands act on the site and environment whose key is in `stephook.config.ts`. With no config
file, they act on the token's site in production.

Each command says what will happen and asks first. In CI, or anywhere without a person at a
terminal, pass `--yes`: without it the command changes nothing and exits with 2.

## Publish the draft

```sh
npx stephook publish --note "New quote journey" --yes
```

It prints the new version, its release number, and the journeys, catalogs and briefs that were
added, changed or removed. When the draft is already live, it says so and releases nothing.

When the draft breaks a rule, it names the document and the step of each problem, publishes nothing
and exits with 1.

## Go back to a version

```sh
npx stephook rollback 3 --yes
```

This makes a new release with the content of version 3. Your draft stays as it is.

## Switch off a journey or the site

```sh
npx stephook kill get-quote --yes
npx stephook kill --site --yes
```

Agents stop getting the journey, or everything on the site, within about a minute. A page that is
already open carries on. It acts on what is live and never publishes your draft.

It stays off through later publishes and rollbacks until you switch it back on:

```sh
npx stephook kill get-quote --undo --yes
```

## When it fails

A command that fails exits with 1 and says what is live. If StepHook could not be reached, or did
not answer, the change may still have happened. Running the command again is safe.

Every flag is in the [CLI reference](/cli/reference/#publish).
