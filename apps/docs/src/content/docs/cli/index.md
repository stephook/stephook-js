---
title: CLI
description: Try journeys on your own page with no account, then link your site and pull its journeys for local work and CI.
sidebar:
  label: Overview
  order: 0
---

The StepHook CLI is the `stephook` package on npm. Run it with `npx`, or add it to your project's dev
dependencies:

```sh
npm i -D stephook
```

The code is in `@stephook/cli`. The `stephook` package only runs it, at the same version, so install
one of the two.

You can write a journey and run it on your own page with no account. It is a draft, kept on your
machine. Your live journeys are in StepHook, where your product team changes them. Neither is ever a
file in your repository.

| Command                                             | What it does                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| [`init`](/cli/init/)                                | Installs the SDK and writes `stephook.config.ts`.                        |
| [`drafts`](/cli/drafts/)                            | Saves, reads and removes draft journeys and catalogs.                    |
| [`look`](/cli/drafts/#see-what-is-on-the-page)      | Lists what is marked on your running page, and what can start there.     |
| [`try`](/cli/drafts/#try-it)                        | Runs a journey on your page and says which step stopped it.              |
| [`dev`](/cli/dev/)                                  | Lets your page on localhost run the drafts, or what you pulled.          |
| [`check`](/cli/check/)                              | Checks the journeys against the markers in your code.                    |
| [`login`](/cli/sign-in/#sign-in)                    | Signs you in or up in your browser, and adds your first site.            |
| [`link`](/cli/sign-in/#link-a-site)                 | Links your site, and uploads the drafts on your machine to it.           |
| [`sites`](/cli/sign-in/#link-a-site)                | Lists your sites, or adds one.                                           |
| [`register`](/cli/register/)                        | Reports the marker keys in your code to your site.                       |
| [`pull`](/cli/sign-in/#pull-journeys)               | Copies the site's published journeys to your machine.                    |
| [`brief`](/cli/dev/#print-a-brief)                  | Prints a brief as your site serves it.                                   |
| [`doctor`](/cli/init/#check-what-is-set-up)         | Shows what is set up, safe to paste into an issue.                       |
| [`guide`](/guides/set-up-with-your-agent/)          | Prints the steps for your coding agent to set StepHook up with you.      |
| [`context`](/cli/drafts/#what-an-agent-reads-first) | Prints the journey format, the marker rules and what there is.           |
| [`mcp`](/cli/mcp/)                                  | Gives your coding agent the same commands as tools.                      |
| [`whoami`](/cli/sign-in/#who-am-i)                  | Shows the organization and the credential the CLI acts with.             |
| [`logout`](/cli/sign-in/#sign-out)                  | Cancels the token that `login` saved, and removes it.                    |
| [`telemetry`](/cli/telemetry/)                      | Says whether the CLI sends anonymous usage data, and turns it on or off. |

In your project, `init` and `link` write `stephook.config.ts`, and no command writes anything else.
Drafts and pulled journeys are kept [in your home folder](/cli/drafts/#where-drafts-are-kept).

To set a site up with a coding agent, start at
[Set up StepHook with your coding agent](/guides/set-up-with-your-agent/).

For the panel that shows your journeys on your own page while you build it, see the
[dev overlay](/cli/dev-overlay/).

The CLI sends anonymous usage data about its commands, and you can turn it off: see
[telemetry](/cli/telemetry/).

Every command takes `--help`. The CLI needs Node 22.18 or later. Every command and flag is in the [CLI reference](/cli/reference/).
