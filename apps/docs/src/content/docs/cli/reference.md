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

- No command publishes, switches a journey on or changes one that was published. A draft goes to
  StepHook switched off, and a person reviews it in the dashboard.
- In your project, only `stephook.config.ts` is ever written. Drafts and pulled journeys are kept
  [in your home folder](/cli/drafts/#where-drafts-are-kept), unless you name a file with `--out`.
- `register` reports the marker keys in your repository to StepHook as elements, and nothing else
  about your code.

Every command takes `--help` (`-h`). `stephook --version` prints the version.

| Command                   | What it does                                                           |
| ------------------------- | ---------------------------------------------------------------------- |
| [`init`](#init)           | Install the SDK and write stephook.config.ts.                          |
| [`login`](#login)         | Sign in or sign up in your browser, and add your first site.           |
| [`link`](#link)           | Link a site, and upload the drafts kept on this machine.               |
| [`sites`](#sites)         | List your sites, or add one.                                           |
| [`drafts`](#drafts)       | List, read, save and remove draft journeys and catalogs.               |
| [`look`](#look)           | See what is marked on your running page, and what can start there.     |
| [`try`](#try)             | Run a journey on your own page, in a browser.                          |
| [`pull`](#pull)           | Copy the linked site's published journeys to this machine.             |
| [`register`](#register)   | Report the repository's marker keys to the linked site.                |
| [`check`](#check)         | Check the journeys against the markers in your code.                   |
| [`dev`](#dev)             | Let your page on localhost run the drafts.                             |
| [`brief`](#brief)         | Print a brief as the site serves it, or list the briefs.               |
| [`doctor`](#doctor)       | Show what is set up, for you or an issue report.                       |
| [`guide`](#guide)         | Print the steps for setting StepHook up, for your agent to follow.     |
| [`context`](#context)     | Print the journey format, the marker rules and what there is, as JSON. |
| [`mcp`](#mcp)             | Run a local MCP server for your coding agent.                          |
| [`whoami`](#whoami)       | Show who the CLI acts as.                                              |
| [`telemetry`](#telemetry) | See or change whether the CLI sends anonymous usage data.              |
| [`logout`](#logout)       | Cancel the token that login saved, and remove it.                      |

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

Writes the key of one of your sites to `stephook.config.ts`, so the other commands know which site you mean. With one site it uses that one. With more, name it. If drafts are kept on this machine, it uploads them to the site as well, switched off, with your marker keys, and then removes them here. It asks once before it does either, and it never replaces something the site already has.

```sh
stephook link [site key] [--yes] [--json]
```

- `site key`: The key of the site to link.

| Flag          | Takes    | What it does                                                                                                              |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--yes`, `-y` | No value | Write the key and upload the drafts without asking, for scripts.                                                          |
| `--json`      | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads                                                          | Writes                                                           | Network  |
| -------------------------------------------------------------- | ---------------------------------------------------------------- | -------- |
| stephook.config.ts, your local drafts and the files git tracks | stephook.config.ts, and the project's folder in your home folder | StepHook |

## `sites`

Lists the sites you can see, with the site key of each environment. `stephook sites add --name <site name>` adds one, which only an admin can do.

```sh
stephook sites [add] [--name <site name>] [--host <host>] [--json]
```

- `action`: `add`, or nothing to list the sites.

| Flag     | Takes         | What it does                                                                                                              |
| -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--name` | `<site name>` | What your team calls the new site.                                                                                        |
| `--host` | `<host>`      | The host the new site runs on, such as `example.com`. You can add it later in the dashboard.                              |
| `--json` | No value      | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads              | Writes  | Network  |
| ------------------ | ------- | -------- |
| stephook.config.ts | Nothing | StepHook |

## `drafts`

Works with draft journeys and catalogs. With no site linked they are kept on this machine, outside your repository, and need no account. With a site linked, `list`, `show` and `save` work with the drafts in StepHook. `save` checks the document first and says what is wrong with it. `show` reads a journey out in plain sentences, and with `--json` prints the document, ready to change and save again.

```sh
stephook drafts [show|save|remove|clear|adopt] [id, file or name] [--kind journey|catalog] [--yes] [--json]
```

- `action`: `list` (the default), `show`, `save`, `remove`, `clear` to remove them all, or `adopt` to take over the drafts of a folder you moved.
- `id, file or name`: The id to show or remove, the JSON file to save (`-` reads standard input), or the name to adopt, from the list.

| Flag          | Takes                | What it does                                                                                                              |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--kind`      | `<journey\|catalog>` | Which kind you mean. Needed only when both have the same id.                                                              |
| `--yes`, `-y` | No value             | Remove every draft without asking, with `clear`.                                                                          |
| `--json`      | No value             | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads                                                                                 | Writes                                   | Network                         |
| ------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------- |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | the project's folder in your home folder | StepHook, once a site is linked |

## `look`

Opens a page of your app on localhost in a browser with no window, and lists every `data-stephook` on it: the element, whether a visitor could use it now, which kinds of step fit it and what it offers to choose from. It also says which of your journeys can start there, and which of their steps have nothing to use yet. It presses nothing, and never prints what a field holds. It uses the Playwright in your project, and works before the SDK is on the page.

```sh
stephook look [address] [--json]
```

- `address`: The page, such as `http://localhost:3000/visit`. Once the address of your app is remembered, a path such as `/visit` is enough. The default is `/`.

| Flag     | Takes    | What it does                                                                                                              |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--json` | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads                                                           | Writes                                                               | Network                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------- |
| stephook.config.ts and the project's folder in your home folder | The address of your app, in the project's folder in your home folder | Your page on localhost, and what it loads |

## `try`

Opens your page on localhost in a browser with no window, runs one journey on it the way an agent would, and says which steps worked and what stopped it. When a step failed, it also lists what was marked on the page at that moment. It stops at the first confirmation, because that is for the visitor. It uses the Playwright in your project, and needs no `stephook dev`.

```sh
stephook try [journey] [--all] [--url <address>] [--value <name=value>] [--confirm accept|decline] [--json]
```

- `journey`: The id of the journey. Not needed when there is only one.

| Flag        | Takes               | What it does                                                                                                                                                         |
| ----------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--all`     | No value            | Run every journey, with the examples in their schemas. They run side by side, or one at a time with `--confirm accept`.                                              |
| `--url`     | `<address>`         | Where your app runs, such as `http://localhost:3000`. It is remembered for the next time. With a path, that page is opened instead of the one the journey starts on. |
| `--value`   | `<name=value>`      | A value for one of the arguments. Repeat it for more. The others take an example from their schema.                                                                  |
| `--confirm` | `<accept\|decline>` | Press the page’s own control at each confirmation, to say yes or no. This does what a visitor’s press does, so use test data.                                        |
| `--json`    | No value            | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`.                                            |

| Reads                                                                                 | Writes                                                              | Network                                   |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | The address you passed, in the project's folder in your home folder | Your page on localhost, and what it loads |

## `pull`

Copies the site's published journeys, catalogs, briefs and settings to this machine, for `check`, `dev`, `try` and your tests. The copy is kept in your home folder, outside your repository, and every other command finds it there.

```sh
stephook pull [--drafts] [--out <file>] [--json]
```

| Flag       | Takes    | What it does                                                                                                              |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--out`    | `<file>` | Write the copy to this file instead. The other commands then need `--file` to read it.                                    |
| `--json`   | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |
| `--drafts` | No value | Pull the draft your product team is working on, instead of the published version.                                         |

| Reads              | Writes                                                         | Network  |
| ------------------ | -------------------------------------------------------------- | -------- |
| stephook.config.ts | the project's folder in your home folder, or the file you name | StepHook |

## `register`

Finds every `data-stephook` written in the files git tracks and reports the keys to your site as elements, so your product team can build journeys on them. It also reports the names of the variables your code sets with `stephook.setVariable`, never their values.

```sh
stephook register [--dry-run] [--json]
```

| Flag        | Takes    | What it does                                                                                                              |
| ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--dry-run` | No value | Print the keys it would report and report nothing.                                                                        |
| `--json`    | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads                | Writes  | Network                      |
| -------------------- | ------- | ---------------------------- |
| The files git tracks | Nothing | StepHook, unless `--dry-run` |

## `check`

Checks your local drafts, or the journeys you pulled, against the markers in your code, and fails when a live journey uses a marker your code lacks, or a variable it never sets. See the [rules](#check-rules) below.

```sh
stephook check [--file <path>] [--format text|json|sarif|prompt] [--json]
```

| Flag       | Takes                         | What it does                                      |
| ---------- | ----------------------------- | ------------------------------------------------- |
| `--file`   | `<path>`                      | Check this file instead.                          |
| `--format` | `<text\|json\|sarif\|prompt>` | How to print the findings. The default is `text`. |
| `--json`   | No value                      | The same as `--format json`.                      |

| Reads                                                                                 | Writes  | Network |
| ------------------------------------------------------------------------------------- | ------- | ------- |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | Nothing | None    |

## `dev`

Serves your local drafts, or what you pulled, to pages on localhost, where the SDK finds them by itself, and lists a link for each brief. Start it before there is any draft if you like: a page shows each one as soon as it is saved and the page is loaded again. Only pages on localhost can read it. Stop it with Ctrl+C.

```sh
stephook dev [--file <path>] [--port <number>] [--host <host>]
```

| Flag     | Takes      | What it does                                                                                                                      |
| -------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `--file` | `<path>`   | Serve this file instead.                                                                                                          |
| `--port` | `<number>` | The port to listen on. The default is 4319.                                                                                       |
| `--host` | `<host>`   | The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host. |

| Reads                                                           | Writes  | Network                   |
| --------------------------------------------------------------- | ------- | ------------------------- |
| stephook.config.ts and the project's folder in your home folder | Nothing | Listens on 127.0.0.1 only |

## `brief`

Prints one brief exactly as your site serves it to an agent. Without a slug, it lists the briefs in the file, or with `--llms` the lines to keep in your site's llms.txt.

```sh
stephook brief [slug] [--file <path>] [--host <host>] [--llms] [--json]
```

- `slug`: Which brief to print.

| Flag     | Takes    | What it does                                                                                                                             |
| -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--file` | `<path>` | Read this file instead.                                                                                                                  |
| `--host` | `<host>` | The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host.        |
| `--llms` | No value | Print a line for each brief the site serves, to add to your llms.txt by hand. `stephook check` says when the file and the briefs differ. |
| `--json` | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`.                |

| Reads                                                           | Writes  | Network |
| --------------------------------------------------------------- | ------- | ------- |
| stephook.config.ts and the project's folder in your home folder | Nothing | None    |

## `doctor`

Shows what is set up on this machine, one line per thing, marked as fine, still to set up, or failed. It also warns when your source holds a placeholder site key, or a key other than the linked one. Outside a project, with no config file and no git repository, it leaves your source alone and says so. It never prints a token, so the output is safe to paste into an issue. It exits with 1 when something failed.

```sh
stephook doctor [--url <site>] [--json]
```

| Flag     | Takes    | What it does                                                                                                                                     |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--url`  | `<site>` | Also read this site's robots.txt and the page's Content-Security-Policy, and warn when they block your briefs or StepHook.                       |
| `--json` | No value | Print the checks as a JSON array of `{ "status", "message" }` objects, for scripts and issue reports, with no colour and nothing else on stdout. |

| Reads                                                                                 | Writes  | Network                 |
| ------------------------------------------------------------------------------------- | ------- | ----------------------- |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | Nothing | Your site, with `--url` |

## `guide`

Prints the guided setup: what a coding agent does, step by step and with you, from the markers in your source to journeys that run on your page. Ask your agent to run `npx stephook@latest guide` and follow it. It needs no account.

```sh
stephook guide [--json]
```

| Flag     | Takes    | What it does                                                                                                              |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--json` | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

| Reads   | Writes  | Network |
| ------- | ------- | ------- |
| Nothing | Nothing | None    |

## `context`

Prints what a coding agent needs before it writes a journey: the format with an example, the marker rules, the keys in your source, and the journeys and catalogs there are. With no site linked it needs no account. The answer is always JSON.

```sh
stephook context [--json]
```

| Flag     | Takes    | What it does                                                               |
| -------- | -------- | -------------------------------------------------------------------------- |
| `--json` | No value | The answer is JSON with or without it, as it is for every command with it. |

| Reads                                                                                 | Writes  | Network                         |
| ------------------------------------------------------------------------------------- | ------- | ------------------------------- |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | Nothing | StepHook, once a site is linked |

## `mcp`

Starts a local MCP server over stdin and stdout, for a coding agent that prefers tools to commands. Each tool runs one of the commands here and gives the same answer as it does with `--json`, so nothing can be done through a tool that you can't do in the terminal. Nothing it does publishes: a person does that in the dashboard. Your agent starts it: see [the MCP server](/cli/mcp/).

```sh
stephook mcp
```

| Reads                                                                                 | Writes                                                                                        | Network                                                |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| stephook.config.ts, the project's folder in your home folder and the files git tracks | the project's folder in your home folder, and stephook.config.ts when your agent links a site | StepHook, once your agent signs in or a site is linked |

## `whoami`

Shows the organization and the credential the CLI acts with: your sign-in, or the token in `STEPHOOK_TOKEN`.

```sh
stephook whoami [--json]
```

| Flag     | Takes    | What it does                                                                                                              |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--json` | No value | Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`. |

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
| `marker-missing`            | error | A live journey or catalog uses a data-stephook that is not in the source.             |
| `draft-marker-missing`      | warn  | A draft or switched-off journey uses a data-stephook that is not in the source.       |
| `marker-unused`             | warn  | A data-stephook in the source that no journey or catalog uses.                        |
| `marker-old-name`           | warn  | The source uses data-stephook-key or data-stephook-value, the old attribute names.    |
| `variable-missing`          | error | A live journey fills in a variable that the source does not set.                      |
| `draft-variable-missing`    | warn  | A draft or switched-off journey fills in a variable that the source does not set.     |
| `variable-name`             | warn  | The source sets a variable with a name that no journey can use.                       |
| `value-on-field`            | warn  | data-stephook-id on a form field, where the value is what the user types.             |
| `value-personal`            | warn  | A data-stephook-id that looks like an email address or a long number.                 |
| `link-secret-field`         | error | A journey offered by link takes a password, payment detail or one-time code.          |
| `link-click-before-confirm` | warn  | A journey offered by link clicks something before its first confirm.                  |
| `link-hash-routing`         | warn  | The site routes with #, but settings say links are written as fragments.              |
| `llms-missing`              | warn  | The site serves a brief that its llms.txt does not link to.                           |
| `llms-outdated`             | warn  | A line of llms.txt links to a brief but doesn't match its title or summary.           |
| `llms-gone`                 | warn  | A line of llms.txt links to a brief the site does not serve.                          |
| `llms-secret-argument`      | error | llms.txt has a journey link that carries a password, payment detail or one-time code. |

## Exit codes

| Code | Meaning                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0    | It did what you asked.                                                                                                                                 |
| 1    | It could not finish, `check` found an error, a draft was not valid, or `try` did not reach the goal. The message says what to do. No stack is printed. |
| 2    | The command line was wrong: an unknown command or flag, or a bad value.                                                                                |

## Environment variables

| Variable                      | What it does                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STEPHOOK_TOKEN`              | A token from the dashboard. It wins over a saved sign-in, and it is how CI signs in.                                                                                    |
| `STEPHOOK_API_URL`            | Use another StepHook address, such as staging. It must be https, except on localhost.                                                                                   |
| `STEPHOOK_DATA_DIR`           | Keep local drafts and pulled files in this folder. The default is `stephook` in `XDG_DATA_HOME`, or `~/.local/share/stephook`, or `%LOCALAPPDATA%\stephook` on Windows. |
| `STEPHOOK_TELEMETRY_DISABLED` | Set to `1` to send no anonymous usage data. In CI, where it is off, set it to `0` to send it.                                                                           |
| `DO_NOT_TRACK`                | Set to `1` to send no anonymous usage data, as with `STEPHOOK_TELEMETRY_DISABLED=1`.                                                                                    |
