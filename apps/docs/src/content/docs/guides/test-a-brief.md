---
title: Test a brief with a headless agent
description: Give an agent you already use the address of your brief and a fixed prompt, then check the link it makes with Playwright. A recipe, not a runner.
draft: true
sidebar:
  order: 3.5
---

StepHook has no agent runner. To see a real agent use your [brief](/reference/briefs/) before you
publish, use one you already have: give it the brief's address and a fixed prompt, take the link it
answers with, and check that link with [`openJourneyLink`](/sdk/testing/). The check is the same
whichever agent you use, so only the first step changes.

The [`brief-agent-check` example](https://github.com/stephook/stephook-js/tree/main/examples/brief-agent-check)
holds the whole script. It needs your own model key and is not part of any required check.

## What the script does

1. It serves the example page and its brief at `/steps/book`.
2. It runs your agent with a fixed prompt:

   ```text
   Read the brief at http://127.0.0.1:5302/steps/book (fetch it with curl). Then make the link that
   books a visit on 2027-03-01 for tyres. Reply with the link only.
   ```

3. It takes the first link to your site in the answer, however the agent quoted it.
4. It opens the link in Playwright with `openJourneyLink`, and checks that the page holds the
   values the prompt asked for and that the run stopped at the first confirm. The helper never
   presses the confirm: a link never submits.

The check fails when the agent gives no link, a link to another journey, values that don't fit the
brief, or a link that doesn't fill the page.

## Choose an agent

Run the script with the agent of your choice. Each one has its own key, and each one changes: check
its current documentation before you rely on a flag. The commands below were checked against each
project's documentation on the date shown, and not run against your site.

### A coding agent, run headless

Claude Code has a non-interactive mode, `claude -p`. The script uses it when you set no other
command:

```sh
pnpm --filter @stephook/example-brief-agent-check check
```

which runs `claude -p "<the prompt>" --allowedTools "Bash(curl *)" --max-turns 8`. It reads your
`ANTHROPIC_API_KEY`. The tool list lets the agent fetch the brief with `curl` and nothing else.
_Flags checked 21 December 2026._

### Any other agent

Set `AGENT_COMMAND` to a command your shell runs. The script puts the prompt in the `PROMPT`
environment variable and reads the agent's answer from the command's output:

```sh
AGENT_COMMAND='my-agent --task "$PROMPT"' pnpm --filter @stephook/example-brief-agent-check check
```

### An agent that drives a browser

Two options drive a real browser, which suits an agent that reads the brief page the way a user's
assistant would:

- **Playwright MCP with any model.** `@playwright/mcp` runs headless with
  `npx @playwright/mcp@latest --headless --isolated`, and goes into an MCP client's config as a
  server with that command and those arguments. Give the client the prompt and read its answer.
  _Options checked 21 December 2026._
- **browser-use.** A Python library: `Agent(task=prompt, llm=..., browser=Browser('chromium'))`,
  then `agent.run_sync().final_result()` is the answer. Print it, and use that script as your
  `AGENT_COMMAND`. _Checked 21 December 2026 against its README; its headless option was not run._

## In GitHub Actions

The example has a GitHub Actions job that runs only when you start it by hand, so a missing key never turns
a pull request red. Copy it, add your key as a secret, and keep it out of your required checks.

## Which agents were tried

No agent has been recorded against this check yet. Each run will be listed here with the agent, its
version and the date, and what it did. What is listed is what happened on that date: it does not
promise that another agent, or the same one later, follows a brief.
