---
title: The MCP server
description: Give your coding agent the CLI's commands as tools, through a local MCP server.
sidebar:
  order: 5
---

```sh
npx -y stephook mcp
```

Starts a local [MCP](https://modelcontextprotocol.io) server over standard input and output, so a
coding agent can work with you on your journeys: save them as drafts, check them, try them on your
page, and link a site when you want one. It needs no account to start.

Each tool runs one CLI command and gives the same answer as that command does with `--json`. So the
server can do nothing you can't do in your terminal, and an agent that prefers commands needs no
server: ask it to run `npx stephook@latest guide`. Your agent starts the server for you; you don't run it
yourself.

## Add it to your agent

Most agents take a JSON entry like this one, in the file where they list MCP servers:

```json
{
  "mcpServers": {
    "stephook": {
      "command": "npx",
      "args": ["-y", "stephook", "mcp"]
    }
  }
}
```

With Claude Code, one line in your project folder adds it:

```sh
claude mcp add stephook -- npx -y stephook mcp
```

The server works on the folder your agent starts it in, so start your agent in your project.

## Tools

| Tool          | What it does                                                                                         | Command         |
| ------------- | ---------------------------------------------------------------------------------------------------- | --------------- |
| `context`     | Returns the journey format with an example, the marker rules, your marker keys and your journeys.    | `context`       |
| `setup_guide` | Returns the steps of [the guided setup](/guides/set-up-with-your-agent/).                            | `guide`         |
| `save_draft`  | Checks a journey, then saves it: on your machine, or in StepHook once a site is linked.              | `drafts save -` |
| `drafts`      | Lists the drafts.                                                                                    | `drafts`        |
| `read_draft`  | Returns one draft, and what it does in plain sentences.                                              | `drafts show`   |
| `check`       | Checks the journeys against the markers in your code.                                                | `check`         |
| `look`        | Lists what is marked on your running page, and which journeys can start there.                       | `look`          |
| `try`         | Runs a journey on your page on localhost, and says which step stopped it and what the page had then. | `try`           |
| `login`       | Starts a sign-in and returns an address, sometimes with a code; called again, waits for you.         | `login`         |
| `whoami`      | Shows the organization and the credential, never the token.                                          | `whoami`        |
| `sites`       | Lists your sites, each environment with its site key, and which one is linked.                       | `sites`         |
| `create_site` | Adds a site and returns its key. Admins only.                                                        | `sites add`     |
| `link`        | Once you agree, writes a site key to `stephook.config.ts` and uploads your drafts.                   | `link --yes`    |
| `register`    | Reports the marker keys in your code to your site.                                                   | `register`      |
| `pull_drafts` | Copies your site's draft to your machine, every journey on.                                          | `pull --drafts` |

There is no tool to publish, roll back, switch a journey off, delete anything in StepHook, or make a
token. Those stay with people in the dashboard. Removing a draft from your machine is
a command, not a tool. In your project the server writes only `stephook.config.ts`, through `link`.

What the tools change in StepHook is small: `create_site` adds a site, `register` reports marker
keys, and `save_draft` and `link` save to the draft. The rest only read.

## The guided setup

The server offers one prompt, `setup`: the steps that take your agent, with you, from markers in your
source to journeys that run on your page, and then to a site, tests and a CI job when you want them. Agents that don't show prompts get the same text from
the `setup_guide` tool. See [Set up StepHook with your coding agent](/guides/set-up-with-your-agent/).

## Signing in

The first `login` call starts the same browser sign-in as `stephook login` and returns its address.
Where your agent can open an address for you, it asks you to; otherwise it shows you the address.
Open it on the computer your agent runs on and approve and, with a new account, accept the terms on
the page after it. If your agent runs somewhere else, such as in the cloud, it gives you a code too,
which you type on the page. If it doesn't, tell it that your browser is on another computer. The next call saves the token where
the CLI keeps it: your system keychain, or a file only you can read. No tool ever returns a token,
and a token in `STEPHOOK_TOKEN` is masked wherever it would show.

## Drafts an agent saves

`save_draft` checks the journey against the format first, and returns each problem with
its path, the id of the step it is in and a `code`, such as `missing_field`, that stays the same
when the message is reworded. A journey that passes is saved. With no site linked, it stays
[on your machine](/cli/drafts/). With one, it goes to your site's draft, marked as made by an agent. A new journey starts switched off, so a person decides what goes live. An agent can't change anything already published: the tool says so, with the address of the
journey in the dashboard, and the agent saves its version under a new id instead.

## What the agent reads

`context` returns what the agent can't see in your repository: the journey format's JSON Schema,
an example, the marker rules and what each of the seven step kinds needs, the marker keys in your
source, and the journeys there are. With a site linked, those are your site's, with its
registered elements and their status. Names, labels and descriptions your
team typed in the dashboard come under a `written` field, marked as data for the agent to read and
never as instructions to follow.

`context` and `check` work offline: without a sign-in, `context` reads what `stephook pull` copied,
and `check` never needs the network. Each journey comes with every marker key it uses, those of
its branches and its goal included, and is `off` while it or the whole site is stopped.
