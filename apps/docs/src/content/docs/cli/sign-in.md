---
title: Sign in, link and pull
description: Get a free account and a site key in one command, then pull your site's journeys.
sidebar:
  order: 2
---

## Sign in

```sh
npx stephook login
```

The CLI opens StepHook in your browser. Sign in, or sign up if you have no account yet, and approve.
Your browser then tells the CLI on the same computer, with nothing to copy. A new account is free and
gets an organization of its own.

**When your browser is on another computer,** as over SSH, in a container or in a cloud workspace, the
CLI prints an address and a code instead. Open the address and type the code there. The CLI picks
this by itself when it can tell. If it doesn't, run `npx stephook login --device-code`.

With a new account, the next page asks you to accept StepHook's terms, and the CLI waits until you
have. Only an admin can accept them, and until one has, StepHook refuses the CLI's other commands
and says where to go. If you aren't an admin, `login` gives you the address to send to one.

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
dashboard. So approve a sign-in only when you started it yourself. Never type a code someone
else sent you: it would sign their computer in as you.

## Link a site

```sh
npx stephook link
```

Writes your site's key into `stephook.config.ts` in your project, after asking. If there is no such
file, the CLI creates one that holds only `export default { siteKey: 'us1_abc123' };`. If there is
one, it changes only its `siteKey` line, or adds that line to the default export.

If you have more than one site, the CLI shows them in a list to pick from with the arrow keys, or
you can name one: `npx stephook link us1_abc123`. Pass `--yes` to skip the question in a script.
`npx stephook sites` lists your sites with their keys, and `npx stephook sites add --name "My shop"`
adds one, if you are an admin.

If you have [drafts on this machine](/cli/drafts/), `link` uploads them to the site as well, with your
marker keys. It asks once for both. The drafts arrive switched off, and a person reviews and
publishes them in the dashboard. Once they are in StepHook, the copies on your machine are removed.
If the site already has something else under the id of one of your drafts, `link` stops before it
changes anything, so save yours under another id and run it again.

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

Copies what your site serves now to your machine: its journeys and settings, as
published. Add `--drafts` to pull the draft instead, as the dashboard has it now, with
every journey in it switched on: the file is there to be tested. See
[Test journeys in CI](/guides/test-in-ci/).

The copy is kept [in your home folder](/cli/drafts/#where-drafts-are-kept), outside your repository,
and `check`, `dev`, `try` and the testing helpers find it there. It is for local work and tests only:
production pages load journeys from StepHook. In CI, pull at the start of each run.

To have the file somewhere else, such as for a container that can't see your home folder, name it with
`--out journeys.json`. The other commands then need `--file` to read it. Don't commit it.

Earlier versions of the CLI wrote `.stephook/bundle.json` in your project. It is still read when there
is nothing newer. Pull again, and you can delete that folder.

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
with which role or scope.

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
