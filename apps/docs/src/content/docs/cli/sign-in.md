---
title: Sign in, link and pull
description: Start without an account or sign in, get a site key, then pull your site's journeys.
sidebar:
  order: 1
---

## Start without an account

```sh
npx stephook link
```

In a project with no site linked, on a machine where nobody is signed in, `link` offers to start
without an account. It makes a site, writes its key into `stephook.config.ts`, and you can go
straight on: [register your markers](/cli/register/), let [your coding agent](/cli/mcp/) save
journeys as drafts, pull them with `npx stephook pull --drafts`, and test them on `localhost`. In a
script, or for a coding agent, `npx stephook link --yes` does the same without asking.

The site belongs to nobody until a person claims it:

```sh
npx stephook claim
```

This prints a link. Open it, sign in or sign up, look at what the site holds, and claim it for your
organization. Only an admin can claim. The link works once, for an hour, and a new one ends the
last. Whoever opens it can claim the site, so send it only to the person who should.

- **A site nobody claims is deleted 72 hours after it was made.** `npx stephook whoami` and
  `npx stephook doctor` show when.
- **Nothing is live before the claim.** An unclaimed site can't publish, and has no hosts and no
  briefs. It holds at most 200 elements, 10 journeys and 5 catalogs.
- **The site key stays the same** after the claim, so nothing in your code changes.

The CLI keeps the site's setup token where it keeps a sign-in, described below, and never in your
project. It works for this one site, from this machine, and stops at the claim. The next command
then says that the site was claimed: run `npx stephook login` to carry on. To make the site, the CLI
sends StepHook the name of your project's folder and of your machine, which the person who claims
the site sees.

Starting this way is not always open. When it isn't, `link` signs you in instead. In CI it never
makes a site: a job needs [a site token](#in-ci).

## Sign in

```sh
npx stephook login
```

The CLI prints a code and opens StepHook in your browser. Sign in, or sign up if you have no account
yet, check that the code matches and approve the device. A new account is free and gets an
organization of its own.

The first time, the CLI then asks for a name for your first site and the host it runs on, such as
`example.com`, and prints the site key. A site key is public: it goes in your pages. You can add the
host later in the dashboard; a site needs one before its first publish. To answer without being
asked, as in a script, pass them: `npx stephook login --name "My shop" --host example.com`.

The CLI keeps its token in the system keychain on macOS, and on Linux where `secret-tool` is
installed. Elsewhere it keeps it in `~/.config/stephook/credentials`, a file only you can read. The
CLI never prints it in full.

The token lasts 30 days. It can read your organization's sites, report markers and save drafts, as
far as your role allows, and add a site if you are an admin. It can never publish, turn a journey
off, or change members, tokens, site settings or exports, whatever your role: those are done in the
dashboard. So approve a sign-in only when you ran `stephook login` yourself, and deny a link or a
code someone else sent you.

## Link a site

```sh
npx stephook link
```

Writes your site's key into `stephook.config.ts` in your project, after asking. If there is no such
file, the CLI creates one that holds only `export default { siteKey: 'us1_abc123' };`. If there is
one, it changes only its `siteKey` line, or adds that line to the default export.

If you have more than one site, the CLI shows them in a list to pick from with the arrow keys, or
you can name one: `npx stephook link us1_abc123`. Pass `--yes` to skip the question in a script.

## Questions, colour and scripts

The CLI asks a question only when a person is at a terminal. In CI (where `CI` is set), when its
input or output is piped, or with `TERM=dumb`, it asks nothing: every question has a flag or an
argument that answers it, and a command that needs an answer it wasn't given stops with exit code 2
and names the flag. Press Ctrl+C or Escape at a question to stop with nothing changed.

Output is in colour only in a terminal. Set `NO_COLOR` to turn colour off, or `FORCE_COLOR=1` to
keep it in a pipe. Spinners show only to a person at a terminal, and draw on stderr, so piped output
stays plain. Run `npx stephook` with no command at a terminal for a menu of the commands.

## Pull journeys

```sh
npx stephook pull
```

Writes what your site serves now to `.stephook/bundle.json`: its journeys, catalogs, briefs and
settings, as published. Add `--drafts` to pull the draft instead, as the dashboard has it now, with
every journey in it switched on: the file is there to be tested. See
[Test journeys in CI](/guides/test-in-ci/).

The CLI adds `.stephook/` to your `.gitignore` the first time. Pulled files are never committed:
production pages load journeys from StepHook, and a pulled file is for local work and tests only. In
CI, pull at the start of each run and let the runner throw the file away.

## In CI

CI signs in with a site token instead of `login`. An admin makes one in the dashboard, under the
site's settings, with the scope the job needs:

| Scope      | Lets the job                                                 |
| ---------- | ------------------------------------------------------------ |
| `read`     | Pull what is published.                                      |
| `drafts`   | Pull what is published, and the draft, to test it.           |
| `register` | Pull what is published, and report the markers in your code. |
| `publish`  | All of that, and publish, roll back and switch off by API.   |

The CLI itself never publishes, rolls back or switches a journey off: those are done in the
dashboard.

Store it as a secret named `STEPHOOK_TOKEN`. The CLI uses it over any saved sign-in. A site token
acts on its own site only, so the job needs no `stephook.config.ts` to pull its production journeys:

```yaml
- run: npx stephook pull
  env:
    STEPHOOK_TOKEN: ${{ secrets.STEPHOOK_TOKEN }}
```

## Who am I

```sh
npx stephook whoami
```

Prints the organization, its plan, and whether the CLI acts with your sign-in or a site token, and
with which role or scope. For a site nobody has claimed, it prints when the site is deleted.

## Sign out

```sh
npx stephook logout
```

Cancels the token saved on this machine, then removes it. A cancelled token stops working within a
minute. It doesn't sign out other machines, and doesn't change `STEPHOOK_TOKEN` if your shell sets
it.

If the CLI can't reach StepHook, it still removes the token here, says that the token was not
cancelled and exits with 1. To end it then, or to sign out a machine you no longer have, use
[your account page](/product-teams/signing-in/#sign-out-a-command-line).

The setup token of a site nobody has claimed stays, because without it the site can't be claimed.
