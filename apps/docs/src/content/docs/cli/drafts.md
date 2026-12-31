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

## Make one by answering questions

Without an agent, or to see what a journey is made of, run this in your terminal while your app runs:

```sh
npx stephook drafts new
```

It asks for the address of your page, opens it in a browser with no window and reads what is marked
with `data-stephook`. From those elements it makes a first version, which you agree to or change:

```text
Where is the page?  http://localhost:3000/visit
✔ Read 5 marked elements on it.
What does a visitor get done here?  Book a visit
What kind of task is it?  Create appointment

Here is a first version, from what is on the page:

  1. Fills in day: a date.
  2. Chooses service: tyres or full-service.
  3. Stops at book. The visitor confirms there.
  Done when booked shows.
```

Then it asks what an agent should know about each value, with the label on your page as the first
answer, saves the draft and offers to try it.

To change a draft the same way:

```sh
npx stephook drafts edit book-a-visit
```

You pick a step, or something about the journey itself, and answer one question. Nothing is saved until you
choose **Save it**. Escape goes back to the list with nothing changed. Everything
[the format](/sdk/journeys/) has can be asked for, branches and answers of your server included, and
**Edit it as JSON** opens the whole document in the editor that `EDITOR` names.

Without Playwright in your project, or when your page doesn't open, it goes on with the names in your
source. Both commands need a terminal with a person at it, and stop once a site is linked: from then
on a journey is changed in the StepHook dashboard.

## Save a draft

```sh
npx stephook drafts save book-a-visit.json
```

Checks the document first. If something is wrong, nothing is saved, and each problem is printed with
its place in the document. A document that passes is saved under its `id`, over an earlier draft with
that id. Pass `-` instead of a file to read it from standard input, so no file is needed at all. The format is in
[Journeys](/sdk/journeys/).

After it saves, the CLI also says when your source lacks a marker the journey needs.

## Read, change and remove

| Command                       | What it does                                                          |
| ----------------------------- | --------------------------------------------------------------------- |
| `stephook drafts`             | Lists the drafts, and the folder they are in.                         |
| `stephook drafts new`         | Makes one by asking you questions.                                    |
| `stephook drafts edit <id>`   | Changes one by asking you questions.                                  |
| `stephook drafts show <id>`   | Reads one out in plain sentences. With `--json`, prints the document. |
| `stephook drafts save <file>` | Checks one and saves it.                                              |
| `stephook drafts remove <id>` | Removes one from this machine.                                        |
| `stephook drafts clear`       | Removes them all, after asking.                                       |

To change a draft without questions, print it with `--json`, change it and save it again.

## See what is on the page

```sh
npx stephook look http://localhost:3000/visit
```

Opens the page in a browser with no window, and lists every `data-stephook` on it:

```text
On http://localhost:3000/visit now
  visit-form  <form>                  visible
  day         <input type="date">     visible
  service     <select>                visible   options: tyres, full-service
  book        <button type="button">  hidden

Journeys
  ✔ book-a-visit  can start here. Not ready yet: book (hidden), booked (missing)
  · cancel-visit  can't start here: it starts on /bookings
```

An element is `visible`, `hidden`, `disabled`, or `covered` by something such as a cookie banner. It is judged by
the same rules as in a real run. `look` shows the page as it opens, so what is hidden now may show after an
earlier step.

It presses nothing, and never prints what a field holds. It works before you add the SDK, and before there is
any journey. Once the address of your app is remembered, a path is enough: `stephook look /visit`.

## Try it

```sh
npx stephook try book-a-visit --url http://localhost:3000
```

Opens your page in a browser with no window, runs the journey on it the way an agent would, and says
which steps worked. When one didn't, it names the step, the marker it needed and what to do next, and
lists what was marked on the page at that moment. Your app has to be running. `stephook dev` doesn't.

- It stops at the first confirmation, because that is for the visitor. To go on, pass
  `--confirm accept`, or `--confirm decline` to say no. That presses the real control on your page,
  so use it only with test data.
- In your terminal it asks for each value, with the example in the journey as the first answer, and when
  a step stops the run it offers to change that step.
- In a script, or for an agent, each argument takes the example in the journey, on every path of a branch. Give your own with `--value day=2027-03-01`, once
  for each.
- It warns when the element that says the journey is done shows before the journey starts. A journey is
  done when that element appears, so it has to be one that shows only then.
- The address is remembered, so you pass `--url` once.

To run every journey, for example after a change to your page:

```sh
npx stephook try --all
```

Each one runs with the examples in its schemas, in a browser session of its own. They run side by side, or one
at a time with `--confirm accept`, because those runs may change the same data. A journey that starts on a page
with a `*` in its address is left out: try it alone, with the whole address in `--url`.

It uses Playwright, from your project. If you don't have it, run `npm i -D @playwright/test` and
`npx playwright install chromium`.

To watch a journey yourself, run [`stephook dev`](/cli/dev/) beside your app, open the page, and
press **Run** in [the dev overlay](/cli/dev-overlay/). It shows each step as it happens.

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
of visitors, and lets your product team change it without a release, stop it at once and see where
it fails.

```sh
npx stephook login
npx stephook link
```

`link` asks once, then uploads your drafts and your marker keys to the site you choose, switched off,
and removes the copies on your machine. If the site already has something else under the id of one of
your drafts, it changes nothing and tells you. From then on the journey is changed in StepHook, and
`drafts save` saves there.
