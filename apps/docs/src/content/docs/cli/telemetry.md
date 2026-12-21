---
title: Telemetry
description: The anonymous usage data the CLI sends, every field of it, and how to turn it off.
sidebar:
  order: 8
---

The `stephook` CLI sends anonymous usage data, so we can see which commands people use, which ones
fail and which ones are slow. It never holds anything about you or your project, and you can turn it
off at any time.

This is the CLI's only telemetry. The SDK on your pages sends nothing without a site key, and with
one it sends only journey events to StepHook. See [Security](/security/).

:::note
Telemetry is built but not switched on yet: the CLI you install today sends nothing. The notice
below appears once it is.
:::

## What is sent

One event per command, after the command has finished. Every field is on this list:

| Field          | What it holds                                                                    |
| -------------- | -------------------------------------------------------------------------------- |
| `distinct_id`  | A random id made on this machine the first time, kept in `telemetry.json`.       |
| `command`      | The command's name, such as `pull`.                                              |
| `flags`        | The names of the flags given, such as `["drafts"]`. Never their values.          |
| `duration_ms`  | How long the command took, in milliseconds.                                      |
| `exit_code`    | How it ended: `0`, `1` or `2`. See the [exit codes](/cli/reference/#exit-codes). |
| `cli_version`  | The CLI's version.                                                               |
| `node_version` | Node's version.                                                                  |
| `os`           | The operating system, such as `darwin`, `linux` or `win32`.                      |
| `arch`         | The processor architecture, such as `arm64` or `x64`.                            |
| `ci`           | `true` when it runs in CI with telemetry turned on, else `false`.                |

It never holds file paths, project or repository names, code, marker keys, site keys, tokens,
arguments or flag values, and it isn't linked to your StepHook account.

Events go to StepHook's project in PostHog, as anonymous events: PostHog makes no person profile
for them and doesn't look up where the request came from.

## When it is sent

- **Never in your way.** The event is sent after the command, and the CLI waits for it at most half
  a second. If it can't be sent, nothing is said and nothing fails.
- **Not on the first run.** The first time, the CLI prints a notice on stderr instead, and sends
  nothing for that command.
- **Not in CI.** When `CI` is set, nothing is sent, unless you set `STEPHOOK_TELEMETRY_DISABLED=0`.

## Turn it off

Any one of these turns it off:

```sh
npx stephook telemetry disable     # on this machine, saved in telemetry.json
export STEPHOOK_TELEMETRY_DISABLED=1
export DO_NOT_TRACK=1
```

`npx stephook telemetry` says whether it is on and why. `npx stephook telemetry enable` turns it
back on.

`telemetry.json` is in the same folder as the CLI's sign-in file: `$XDG_CONFIG_HOME/stephook`,
`%APPDATA%\stephook` on Windows, else `~/.config/stephook`.
