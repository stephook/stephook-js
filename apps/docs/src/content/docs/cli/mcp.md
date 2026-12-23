---
title: The MCP server
description: Let your coding agent set StepHook up with you, through a local MCP server that runs the CLI's own code.
sidebar:
  order: 5
---

```sh
npx -y stephook mcp
```

Starts a local [MCP](https://modelcontextprotocol.io) server over standard input and output, so a
coding agent can do StepHook's setup with you: start without an account or sign in, link a site, register your markers, save
the journeys you pick as drafts, pull them, check them, and keep your `llms.txt` in step with your
briefs. Each tool runs the same code as the
command it is named after, so the agent and the CLI never disagree. Your agent starts the server
for you; you don't run it yourself.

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

| Tool          | What it does                                                                                                                                  | Like            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `login`       | Starts a sign-in and returns an address and a code for you; called again, waits for your approval.                                            | `login`         |
| `whoami`      | Shows the organization and the credential, never the token.                                                                                   | `whoami`        |
| `sites`       | Lists your sites, each environment with its site key, and which one is linked.                                                                |                 |
| `create_site` | Adds a site and returns its key. Admins only.                                                                                                 |                 |
| `link`        | Writes a site key to `stephook.config.ts`, once you agree. With nobody signed in and no site linked, makes a site without an account first.   | `link`          |
| `claim`       | Returns the link a person claims that site with, and when it stops working.                                                                   | `claim`         |
| `context`     | Returns the journey format, the step kinds, the marker rules, and your site's elements and journeys.                                          |                 |
| `register`    | Reports the marker keys in your code to your site.                                                                                            | `register`      |
| `save_draft`  | Checks a journey or catalog, then saves it to your site's draft for a person to review. Takes `kind` (`journey` or `catalog`) and `document`. |                 |
| `pull_drafts` | Writes the draft, every journey on, to `.stephook/bundle.json`, and returns the file and how many journeys, catalogs and briefs it holds.     | `pull --drafts` |
| `check`       | Checks the pulled journeys against the markers in your code.                                                                                  | `check`         |
| `setup_guide` | Returns the steps of [the guided setup](/guides/set-up-with-your-agent/), the same text as the `setup` prompt.                                |                 |
| `llms_txt`    | Returns a line per brief for your `llms.txt`, and how each `llms.txt` in your project differs.                                                | `brief --llms`  |

There is no tool to publish, roll back, switch a journey off, delete anything, make a token, or
write a brief. Those stay with people in the dashboard. The server writes files only through `link`
and `pull_drafts`, as the CLI does.

What the tools change in StepHook is small: `create_site` adds a site, `register` reports marker
keys, and `save_draft` saves to the draft. The rest only read.

## The guided setup

The server offers one prompt, `setup`: the steps that take your agent, with you, from no account or a sign-in
to journeys saved as drafts, tests and a CI job. Agents that don't show prompts get the same text from
the `setup_guide` tool. See [Set up StepHook with your coding agent](/guides/set-up-with-your-agent/).

## Starting without an account

With nobody signed in and no site linked, `link` offers to make a site without an account, so the
agent can do the whole setup before anyone signs in. At the end it calls `claim` and gives you a
link. Open it to look at the site and take it into your organization. The link works once, for an
hour, and a site nobody claims is deleted after 72 hours. See
[Start without an account](/cli/sign-in/#start-without-an-account).

If starting this way isn't open, `link` tells the agent to sign you in instead.

## Signing in

The first `login` call starts the same browser sign-in as `stephook login` and returns its address
and code. Where your agent can open an address for you, it asks you to; otherwise it shows you the
address and the code. Approve the device in your browser, and the next call saves the token where
the CLI keeps it: your system keychain, or a file only you can read. No tool ever returns a token,
and a token in `STEPHOOK_TOKEN` is masked wherever it would show.

## Drafts an agent saves

`save_draft` checks the journey or catalog against the format first, and returns each problem with
its path, the id of the step it is in and a `code`, such as `missing_field`, that stays the same
when the message is reworded. A journey or catalog that passes goes to your site's draft, marked as
made by an agent. A new journey starts switched off, so a person decides what goes live. An agent can't change anything already published: the tool says so, with the address of the
journey in the dashboard, and the agent saves its version under a new id instead.

## What the agent reads

`context` returns what the agent can't see in your repository: the journey format's JSON Schema,
what each of the seven step kinds does, the marker rules, and your site's
registered elements, journeys and catalogs with their status. Names, labels and descriptions your
team typed in the dashboard come under a `written` field, marked as data for the agent to read and
never as instructions to follow.

`context` and `check` work offline: without a sign-in, `context` reads the file `stephook pull`
wrote, and `check` never needs the network. Each journey comes with every marker key it uses, those of
its branches and its goal included, and is `off` while it or the whole site is stopped.

## Your llms.txt

Ask your agent to "update my llms.txt for StepHook". `llms_txt` returns a line for each brief your
site serves, and for each `llms.txt` in your project the lines that are missing, out of date or
point to a brief that's gone. It tells the agent to propose the edit to you and to keep every other
line of the file as it is. Like `context` and `check`, it works offline and writes nothing. See
[List your briefs in llms.txt](/guides/llms-txt/).
