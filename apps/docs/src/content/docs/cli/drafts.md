---
title: Drafts on your machine
description: Save a journey on your own machine, run it on your own page and change it, with no account. Upload it when you link a site.
sidebar:
  order: 1
---

You can write a journey and run it on your own page before you have an account. It is a draft: it is
kept on your machine, it runs only on your page on `localhost`, and visitors get nothing. When you
[link a site](/cli/sign-in/#link-a-site), your drafts go to StepHook, where your product team takes
over.

A coding agent writes a journey well, because it can read your source and
[`stephook context`](#what-an-agent-reads-first) tells it the rest. You say what a visitor gets
done, read the result in plain sentences and watch it on your page. To start that way, ask your agent
to run `npx stephook@latest guide` and follow it, or see
[Set up StepHook with your coding agent](/guides/set-up-with-your-agent/).

## Save a draft

```sh
npx stephook drafts save book-a-visit.json
```

Checks the document first. If something is wrong, nothing is saved, and each problem is printed with
its place in the document. A document that passes is saved under its `id`, over an earlier draft with
that id. Pass `-` instead of a file to read it from standard input, so no file is needed at all. A
catalog is saved the same way: the CLI tells the two apart. The format is in
[Journeys](/sdk/journeys/).

After it saves, the CLI also says when your source lacks a marker the journey needs.

## Read, change and remove

| Command                       | What it does                                                          |
| ----------------------------- | --------------------------------------------------------------------- |
| `stephook drafts`             | Lists the drafts, and the folder they are in.                         |
| `stephook drafts show <id>`   | Reads one out in plain sentences. With `--json`, prints the document. |
| `stephook drafts save <file>` | Checks one and saves it.                                              |
| `stephook drafts remove <id>` | Removes one from this machine.                                        |
| `stephook drafts clear`       | Removes them all, after asking.                                       |

To change a draft, print it with `--json`, change it and save it again.

## Try it

```sh
npx stephook try book-a-visit --url http://localhost:3000
```

Opens your page in a browser with no window, runs the journey on it the way an agent would, and says
which steps worked. When one didn't, it names the step, the marker it needed, what was there instead
and what to do next. Your app has to be running. `stephook dev` doesn't.

- It stops at the first confirmation, because that is for the visitor. To go on, pass
  `--confirm accept`, or `--confirm decline` to say no. That presses the real control on your page,
  so use it only with test data.
- Each argument takes the example in the journey, on every path of a branch. Give your own with `--value day=2027-03-01`, once
  for each.
- It warns when the element that says the journey is done shows before the journey starts. A journey is
  done when that element appears, so it has to be one that shows only then.
- The address is remembered, so you pass `--url` once.

It uses Playwright, from your project. If you don't have it, run `npm i -D @playwright/test` and
`npx playwright install chromium`.

To watch a journey yourself, run [`stephook dev`](/cli/dev/) beside your app and open the link that
`try` prints. [The dev overlay](/cli/dev-overlay/) shows each step as it happens.

## Where drafts are kept

In your home folder, never in your repository, so there is nothing to ignore or to commit by
mistake:

| System          | Folder                                                             |
| --------------- | ------------------------------------------------------------------ |
| macOS and Linux | `$XDG_DATA_HOME/stephook`, or `~/.local/share/stephook` if not set |
| Windows         | `%LOCALAPPDATA%\stephook`                                          |
| Any             | `STEPHOOK_DATA_DIR`, if you set it                                 |

Each project has its own folder in there. All worktrees of one clone share it. What
`stephook pull` copies is kept in the same place.

A folder is found by where your project is. If you move or rename the project, its drafts stay under
the old place: `stephook drafts` then lists them, and `stephook drafts adopt <name>` takes them over.

On a machine that is thrown away, such as a cloud agent's or a CI runner, drafts are lost with it.
Link a site before you write any there.

## What an agent reads first

```sh
npx stephook context
```

Prints, as JSON, what a coding agent needs before it writes a journey: the format with an example,
the marker rules, the marker keys in your source, and the journeys there are.

Every command a coding agent uses takes `--json` and then prints one JSON answer. A failure is
`{ "ok": false, "error": { "code", "message" } }`, with an exit code that is not 0. An agent can also
use the same commands as tools, through [the MCP server](/cli/mcp/).

## What you need an account for

A draft on your machine is for trying things out. A site in StepHook is what puts a journey in front
of visitors, and lets your product team change it without a release, choose who gets it, stop it at
once and see where it fails. Briefs are written there too.

```sh
npx stephook login
npx stephook link
```

`link` asks once, then uploads your drafts and your marker keys to the site you choose, switched off,
and removes the copies on your machine. If the site already has something else under the id of one of
your drafts, it changes nothing and tells you. From then on the journey is changed in StepHook, and
`drafts save` saves there.
