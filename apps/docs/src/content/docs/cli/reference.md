---
title: CLI reference
description: Every command, flag and exit code of the stephook command line.
sidebar:
  order: 9
---

<!-- Generated from the command definitions by scripts/build-cli-reference.mjs. Do not edit this page by hand. -->

This page lists every command of the `stephook` command line. For a walk through them, start at the
[overview](/cli/).

Three things hold for every command:

- The CLI never writes a journey, catalog or brief. There is no command that uploads one: they are
  written in the StepHook dashboard.
- `pull` is the only command that writes data from StepHook, and the files it writes are never
  committed.
- `register` reports the marker keys in your repository to StepHook as elements, and nothing else
  about your code.

Every command takes `--help` (`-h`). `stephook --version` prints the version.

| Command                   | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| [`init`](#init)           | Install the SDK and write stephook.config.ts.                 |
| [`login`](#login)         | Sign in or sign up in your browser, and add your first site.  |
| [`link`](#link)           | Write a site's key into stephook.config.ts.                   |
| [`pull`](#pull)           | Write the site's published journeys to .stephook/bundle.json. |
| [`register`](#register)   | Report the repository's marker keys to the linked site.       |
| [`check`](#check)         | Check the pulled journeys against the markers in your code.   |
| [`dev`](#dev)             | Serve the pulled journeys and briefs on this machine.         |
| [`brief`](#brief)         | Print a brief as the site serves it, or list the briefs.      |
| [`publish`](#publish)     | Publish the site's draft.                                     |
| [`rollback`](#rollback)   | Make an earlier version live again.                           |
| [`kill`](#kill)           | Switch a journey or the whole site off, or back on.           |
| [`doctor`](#doctor)       | Show what is set up, for you or an issue report.              |
| [`mcp`](#mcp)             | Run a local MCP server for your coding agent.                 |
| [`whoami`](#whoami)       | Show who the CLI acts as.                                     |
| [`telemetry`](#telemetry) | See or change whether the CLI sends anonymous usage data.     |
| [`logout`](#logout)       | Cancel the token that login saved, and remove it.             |

## `init`

Installs the SDK with your package manager, writes `stephook.config.ts` if there is none, and prints the lines that start the SDK. It needs no account and asks nothing. Run it again and it keeps what is already set up. With no `package.json`, it prints the script tag instead.

```sh
stephook init
```

| Reads                          | Writes                                                                | Network                                        |
| ------------------------------ | --------------------------------------------------------------------- | ---------------------------------------------- |
| package.json and the lock file | stephook.config.ts, and the SDK in your dependencies if it is missing | Only what your package manager does to install |

## `login`

Opens your browser to sign in or sign up, then saves a token on this machine. If your organization has no site yet, it adds one: it asks for its name and host, or takes them from `--name` and `--host`. In CI, set `STEPHOOK_TOKEN` instead.

```sh
stephook login [--name <site name>] [--host <host>]
```

| Flag     | Takes         | What it does                                                                                              |
| -------- | ------------- | --------------------------------------------------------------------------------------------------------- |
| `--name` | `<site name>` | The name of your first site, if your organization has none yet. The default is the project folder's name. |
| `--host` | `<host>`      | The host your first site runs on, such as `example.com`. You can add it later in the dashboard.           |

| Reads                   | Writes                                                          | Network  |
| ----------------------- | --------------------------------------------------------------- | -------- |
| Nothing in your project | A token in your keychain, or a private file in your home folder | StepHook |

## `link`

Writes the key of one of your sites to `stephook.config.ts`, so the other commands know which site you mean. With one site it uses that one. With more, name it.

```sh
stephook link [site key] [--yes]
```

- `site key`: The key of the site to link.

| Flag          | Takes    | What it does                               |
| ------------- | -------- | ------------------------------------------ |
| `--yes`, `-y` | No value | Write the key without asking, for scripts. |

| Reads              | Writes             | Network  |
| ------------------ | ------------------ | -------- |
| stephook.config.ts | stephook.config.ts | StepHook |

## `pull`

Writes the site's published journeys, catalogs, briefs and settings to `.stephook/bundle.json`. It is the only command that writes data from StepHook, and the files it writes are never committed.

```sh
stephook pull [--drafts]
```

| Flag       | Takes    | What it does                                                                      |
| ---------- | -------- | --------------------------------------------------------------------------------- |
| `--drafts` | No value | Pull the draft your product team is working on, instead of the published version. |

| Reads              | Writes                                                       | Network  |
| ------------------ | ------------------------------------------------------------ | -------- |
| stephook.config.ts | .stephook/bundle.json, and a `.stephook/` line in .gitignore | StepHook |

## `register`

Finds every `data-stephook-key` written in the files git tracks and reports the keys to your site as elements, so your product team can build journeys on them.

```sh
stephook register [--dry-run]
```

| Flag        | Takes    | What it does                                       |
| ----------- | -------- | -------------------------------------------------- |
| `--dry-run` | No value | Print the keys it would report and report nothing. |

| Reads                | Writes  | Network                      |
| -------------------- | ------- | ---------------------------- |
| The files git tracks | Nothing | StepHook, unless `--dry-run` |

## `check`

Checks the pulled journeys against the markers in your code and fails when a live journey uses a marker your code lacks. See the [rules](#check-rules) below.

```sh
stephook check [--file <path>] [--format text|json|sarif|prompt]
```

| Flag       | Takes                         | What it does                                                              |
| ---------- | ----------------------------- | ------------------------------------------------------------------------- |
| `--file`   | `<path>`                      | Check this file instead of `.stephook/bundle.json`. No account is needed. |
| `--format` | `<text\|json\|sarif\|prompt>` | How to print the findings. The default is `text`.                         |

| Reads                                          | Writes  | Network |
| ---------------------------------------------- | ------- | ------- |
| .stephook/bundle.json and the files git tracks | Nothing | None    |

## `dev`

Serves the pulled file on your own machine, so a page there can read it with the SDK in debug mode, and lists a link for each brief. Only pages on localhost can read it. Stop it with Ctrl+C.

```sh
stephook dev [--file <path>] [--port <number>] [--host <host>]
```

| Flag     | Takes      | What it does                                                                                                                      |
| -------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `--file` | `<path>`   | Serve this file instead of `.stephook/bundle.json`.                                                                               |
| `--port` | `<number>` | The port to listen on. The default is 4319.                                                                                       |
| `--host` | `<host>`   | The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host. |

| Reads                 | Writes  | Network                   |
| --------------------- | ------- | ------------------------- |
| .stephook/bundle.json | Nothing | Listens on 127.0.0.1 only |

## `brief`

Prints one brief exactly as your site serves it to an agent. Without a slug, it lists the briefs in the file, or with `--llms` the lines to keep in your site's llms.txt.

```sh
stephook brief [slug] [--file <path>] [--host <host>] [--llms]
```

- `slug`: Which brief to print.

| Flag     | Takes    | What it does                                                                                                                             |
| -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--file` | `<path>` | Read this file instead of `.stephook/bundle.json`.                                                                                       |
| `--host` | `<host>` | The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host.        |
| `--llms` | No value | Print a line for each brief the site serves, to add to your llms.txt by hand. `stephook check` says when the file and the briefs differ. |

| Reads                 | Writes  | Network |
| --------------------- | ------- | ------- |
| .stephook/bundle.json | Nothing | None    |

## `publish`

Publishes the draft written in the dashboard, and prints the new version and what changed. When the draft breaks a rule, it names each document and step, and publishes nothing. It needs a site token with the scope `publish` in `STEPHOOK_TOKEN`.

```sh
stephook publish [--note <text>] [--yes]
```

| Flag          | Takes    | What it does                                   |
| ------------- | -------- | ---------------------------------------------- |
| `--note`      | `<text>` | What changed and why, for the release history. |
| `--yes`, `-y` | No value | Publish without asking, for scripts.           |

| Reads              | Writes                  | Network  |
| ------------------ | ----------------------- | -------- |
| stephook.config.ts | Nothing on this machine | StepHook |

## `rollback`

Makes a new release with the content of an earlier version. The draft stays as it is, and what is switched off stays off. It needs a site token with the scope `publish` in `STEPHOOK_TOKEN`.

```sh
stephook rollback <version> [--yes]
```

- `version`: The number of the version to make live.

| Flag          | Takes    | What it does                           |
| ------------- | -------- | -------------------------------------- |
| `--yes`, `-y` | No value | Roll back without asking, for scripts. |

| Reads              | Writes                  | Network  |
| ------------------ | ----------------------- | -------- |
| stephook.config.ts | Nothing on this machine | StepHook |

## `kill`

Switches one journey, or the whole site, off within about a minute, without publishing the draft. It stays off until `--undo` switches it back on. It needs a site token with the scope `publish` in `STEPHOOK_TOKEN`.

```sh
stephook kill [journey id] [--site] [--undo] [--yes]
```

- `journey id`: The journey to switch.

| Flag          | Takes    | What it does                                  |
| ------------- | -------- | --------------------------------------------- |
| `--site`      | No value | Switch the whole site instead of one journey. |
| `--undo`      | No value | Switch it back on.                            |
| `--yes`, `-y` | No value | Do it without asking, for scripts.            |

| Reads              | Writes                  | Network  |
| ------------------ | ----------------------- | -------- |
| stephook.config.ts | Nothing on this machine | StepHook |

## `doctor`

Shows what is set up on this machine, one line per thing, marked as fine, still to set up, or failed. It also warns when your source holds a placeholder site key, or a key other than the linked one. It never prints a token, so the output is safe to paste into an issue. It exits with 1 when something failed.

```sh
stephook doctor [--url <site>]
```

| Flag    | Takes    | What it does                                                                                      |
| ------- | -------- | ------------------------------------------------------------------------------------------------- |
| `--url` | `<site>` | Also read this site's robots.txt, and warn when it blocks your briefs from agents that follow it. |

| Reads                                        | Writes  | Network                              |
| -------------------------------------------- | ------- | ------------------------------------ |
| stephook.config.ts and .stephook/bundle.json | Nothing | StepHook, and your site with `--url` |

## `mcp`

Starts a local MCP server over stdin and stdout, so a coding agent can do StepHook's setup with you: sign in, link a site, register markers, save journeys and catalogs as drafts, pull them and check them. It runs the same code as the commands here. Nothing it does publishes: a person does that in the dashboard. Your agent starts it: see [the MCP server](/cli/mcp/).

```sh
stephook mcp
```

| Reads                                                              | Writes                                                                                             | Network  |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | -------- |
| stephook.config.ts, .stephook/bundle.json and the files git tracks | stephook.config.ts and .stephook/bundle.json, only when your agent links a site or pulls the draft | StepHook |

## `whoami`

Shows the organization and the credential the CLI acts with: your sign-in, or the token in `STEPHOOK_TOKEN`.

```sh
stephook whoami
```

| Reads                   | Writes  | Network  |
| ----------------------- | ------- | -------- |
| Nothing in your project | Nothing | StepHook |

## `telemetry`

The CLI sends anonymous usage data: the command, the names of the flags used, how long it took, how it ended, and the CLI, Node and OS versions. Never paths, code, site keys, tokens or flag values. `status` says whether it is on and why, `disable` turns it off on this machine and `enable` turns it back on. It is off in CI, and `STEPHOOK_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1` turn it off anywhere. See [telemetry](https://docs.stephook.com/cli/telemetry/).

```sh
stephook telemetry [status|enable|disable]
```

- `action`: `status` (the default), `enable` or `disable`.

| Reads                                                        | Writes                                                         | Network |
| ------------------------------------------------------------ | -------------------------------------------------------------- | ------- |
| Your telemetry choice, in telemetry.json in your home folder | telemetry.json in your home folder, for `enable` and `disable` | Nothing |

## `logout`

Cancels the token that `login` saved, so it stops working, and removes it from this machine. If StepHook cannot be reached, it still removes the token here, says that the token was not cancelled and exits with 1. It leaves `STEPHOOK_TOKEN` alone, because that is set outside the CLI.

```sh
stephook logout
```

| Reads                   | Writes                  | Network  |
| ----------------------- | ----------------------- | -------- |
| Nothing in your project | Removes the saved token | StepHook |

## Check rules

Each check has an id and a level. A level of `error` makes `check` exit with 1. Change a level, or
turn a check `off`, under `checks` in `stephook.config.ts`.

| Check                       | Level | Finds                                                                                 |
| --------------------------- | ----- | ------------------------------------------------------------------------------------- |
| `bundle-invalid`            | error | A journey, catalog, brief or setting in the file is not valid.                        |
| `bundle-advice`             | warn  | Something in the file is valid but worth fixing.                                      |
| `marker-missing`            | error | A live journey or catalog uses a data-stephook-key that is not in the source.         |
| `draft-marker-missing`      | warn  | A draft or switched-off journey uses a data-stephook-key that is not in the source.   |
| `marker-unused`             | warn  | A data-stephook-key in the source that no journey or catalog uses.                    |
| `value-on-field`            | warn  | data-stephook-value on a form field, where the value is what the user types.          |
| `value-personal`            | warn  | A data-stephook-value that looks like an email address or a long number.              |
| `link-secret-field`         | error | A journey offered by link takes a password, payment detail or one-time code.          |
| `link-click-before-confirm` | warn  | A journey offered by link clicks something before its first confirm.                  |
| `link-hash-routing`         | warn  | The site routes with #, but settings say links are written as fragments.              |
| `llms-missing`              | warn  | The site serves a brief that its llms.txt does not link to.                           |
| `llms-outdated`             | warn  | A line of llms.txt links to a brief but doesn't match its title or summary.           |
| `llms-gone`                 | warn  | A line of llms.txt links to a brief the site does not serve.                          |
| `llms-secret-argument`      | error | llms.txt has a journey link that carries a password, payment detail or one-time code. |

## Exit codes

| Code | Meaning                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------- |
| 0    | It did what you asked.                                                                            |
| 1    | It could not finish, or `check` found an error. The message says what to do. No stack is printed. |
| 2    | The command line was wrong: an unknown command or flag, or a bad value.                           |

## Environment variables

| Variable                      | What it does                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `STEPHOOK_TOKEN`              | A token from the dashboard. It wins over a saved sign-in, and it is how CI signs in.          |
| `STEPHOOK_API_URL`            | Use another StepHook address, such as staging. It must be https, except on localhost.         |
| `STEPHOOK_TELEMETRY_DISABLED` | Set to `1` to send no anonymous usage data. In CI, where it is off, set it to `0` to send it. |
| `DO_NOT_TRACK`                | Set to `1` to send no anonymous usage data, as with `STEPHOOK_TELEMETRY_DISABLED=1`.          |
