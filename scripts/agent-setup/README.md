# Can a coding agent set StepHook up alone?

`run.mjs` gives Claude Code or Codex a small app and one sentence, and leaves it alone with StepHook.
Then it checks what the agent made, and records how it went. Run it before a release, and compare it
with the release before: that shows whether a change to the CLI, the MCP server or the setup guide
helped agents.

It uses a model, so it costs money or part of your plan. Nothing in CI starts it.

```sh
# What npm has now
node scripts/agent-setup/run.mjs --agent claude --with commands --with mcp --out before

# This checkout, before it is released
pnpm build
for package in protocol sdk cli stephook; do
  pnpm --dir packages/$package pack --pack-destination "$PWD/packed"
done
node scripts/agent-setup/run.mjs --agent claude --with commands --with mcp --packages packed --out after

node scripts/agent-setup/report.mjs before/results.jsonl after/results.jsonl
```

One run says little, because agents don't do the same thing twice. Use `--runs 3` before you call a
difference real, and compare runs of the same model only. Runs from before
SDK 0.13.0 had no signed-in customer, so their minutes and tokens are for less work. `--help` lists the other options.

`--agent reference` is a script that does the setup without a model. It is free, and shows that the
app, the commands and the checks still fit together. Run it first.

## What happens in a run

1. The app in `app/` is copied to a new repository. It books a visit to a garage. Which field it asks
   for depends on the service, and one line shows both the errors and the success: both made agents
   stumble before. A customer is signed in, and can sign out or change without a page load. The form asks
   for their phone number, which the site knows.
2. The agent gets the prompt from our docs. Each time it stops to ask, it gets the same answer, which
   says yes or no and never helps.
3. The run ends when the agent has seen a journey reach its end with its own `try`, when it is still
   not done after 6 answers, or at the limits for time and cost.

A run passed when all of this is true:

- the agent's own `try` reached the end;
- a journey is saved, and no file of the repository holds one;
- the page passes the site key from `stephook.config.ts` to `init`, also while it is empty;
- the SDK warns of nothing in the console, such as an option that `init` does not have;
- the page has markers, and looks the same to a visitor, picture by picture;
- the journey books each of the two services, when we try it;
- it takes the phone number from the page, with a variable, and never gives one customer's number to the
  next, when we sign out and sign in as someone else.

A run in which the agent could not start, or found no npm in its shell, says nothing about StepHook.
It ends as "no result" and is left out.

`results.jsonl` has one line for each run, with the minutes, tokens, cost and answers it took, and
its wrong turns: each StepHook command or tool that refused, and what it said. Next to it are the
transcript, the change to the app and the journeys.

## Before you start one

- **Sign the agent in, or set its key.** Signed in with a plan, a run counts towards the plan's
  limits. Claude Code reports what it would have cost through the API. Codex reports tokens only.
- **Know what the agent may do.** It works in a temporary folder, with none of your own settings or
  MCP servers. But Claude Code may run `node` and `npx` there, which can do anything you can. Use
  `--full-access` only on a machine you throw away. Codex runs in its sandbox without it.
- **On macOS, give Codex `--allow-browser`,** if the owner of the machine agrees. Its sandbox stops
  Chromium there, and a developer would be asked to approve the command. With this option
  `npx stephook try` and `npx stephook look` are approved before the run, and every other request is
  refused. Rules of your own in `~/.codex/rules` then count too.
- **Free the ports** 4319 and 5173. Runs go one at a time, because each uses both.
- **On a machine that can't download browsers,** such as a cloud one, set `PLAYWRIGHT_BROWSERS_PATH`
  to a folder with the builds of both Playwrights: this repository's, for the checks, and the newest
  one, which the agent installs in the app. `CHROMIUM_PATH` is for the checks only: `stephook try`
  doesn't read it.
- **Runs share `/tmp`.** What an agent makes there is removed after its run, and what was there before
  stays. If an agent used such a file, the results name it in `foundInTmp`: it may have changed how
  the run went.
- **Read a transcript before you share it.** Keys in the environment are taken out. Nothing else is.
