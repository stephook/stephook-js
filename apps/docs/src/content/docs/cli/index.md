---
title: CLI
description: Sign in, link your site and pull its published journeys for local work and CI.
sidebar:
  label: Overview
  order: 0
---

The StepHook CLI is the `stephook` package on npm. Run it with `npx`, or add it to your project's dev
dependencies:

```sh
npm i -D stephook
```

Journeys, catalogs and briefs are written in the StepHook dashboard, never in your repository. The
CLI uploads no journey. What it does with your project:

| Command                                                  | What it does                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------ |
| [`init`](/cli/init/)                                     | Installs the SDK and writes `stephook.config.ts`.                        |
| [`login`](/cli/sign-in/#sign-in)                         | Signs you in or up in your browser, and adds your first site.            |
| [`link`](/cli/sign-in/#link-a-site)                      | Writes your site's key into `stephook.config.ts`.                        |
| [`register`](/cli/register/)                             | Reports the marker keys in your code to your site.                       |
| [`pull`](/cli/sign-in/#pull-journeys)                    | Writes the site's published journeys to `.stephook/`.                    |
| [`check`](/cli/check/)                                   | Checks those journeys against the markers in your code.                  |
| [`dev`](/cli/dev/)                                       | Serves those journeys and briefs on your own machine.                    |
| [`brief`](/cli/dev/#print-a-brief)                       | Prints a brief as your site serves it.                                   |
| [`publish`](/cli/publish/)                               | Publishes the draft written in the dashboard.                            |
| [`rollback`](/cli/publish/#go-back-to-a-version)         | Makes an earlier version live again.                                     |
| [`kill`](/cli/publish/#switch-off-a-journey-or-the-site) | Switches a journey or the site off, or back on.                          |
| [`doctor`](/cli/init/#check-what-is-set-up)              | Shows what is set up, safe to paste into an issue.                       |
| [`mcp`](/cli/mcp/)                                       | Runs a local MCP server so your coding agent can set up with you.        |
| [`whoami`](/cli/sign-in/#who-am-i)                       | Shows the organization and the credential the CLI acts with.             |
| [`logout`](/cli/sign-in/#sign-out)                       | Cancels the token that `login` saved, and removes it.                    |
| [`telemetry`](/cli/telemetry/)                           | Says whether the CLI sends anonymous usage data, and turns it on or off. |

The pull command is the only one that writes data, and pulled files are never committed. `init`
and `link` write only `stephook.config.ts`.

For the panel that shows your journeys on your own page while you build it, see the
[dev overlay](/cli/dev-overlay/).

The CLI sends anonymous usage data about its commands, and you can turn it off: see
[telemetry](/cli/telemetry/).

Every command takes `--help`. The CLI needs Node 22.18 or later. Every command and flag is in the [CLI reference](/cli/reference/).
