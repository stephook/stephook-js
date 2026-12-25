---
title: Browsers and agents
description: Which browsers and agents StepHook is tested with, how long a version is supported and how deprecations are announced.
sidebar:
  order: 6
---

This page says what is tested, what should work but isn't tested, and what to expect when a new
version comes out.

## Browsers

The SDK's browser tests and the example apps run on every pull request, in the three engines that
[Playwright](https://playwright.dev) ships:

| Engine   | Version tested | What it stands for            | Oldest version that should work |
| -------- | -------------- | ----------------------------- | ------------------------------- |
| Chromium | 159            | Chrome, Edge                  | Chrome 116, Edge 116            |
| Firefox  | 159            | Firefox                       | Firefox 124                     |
| WebKit   | 27.2           | The engine Safari is built on | Safari 17.4, on Mac and iOS     |

- **Supported** means the current stable release of Chrome, Edge, Firefox and Safari. A fault there
  is a bug, and we fix it.
- **The engines are not the browsers.** The tests run Playwright's builds on Linux, not Chrome,
  Edge, Firefox or Safari as your visitors install them.
- **The oldest versions are not tested.** They are the first ones with
  [`AbortSignal.any`](https://caniuse.com/mdn-api_abortsignal_any_static), the newest browser
  feature the SDK can't do without. Older browsers are not supported.
- **Phones and tablets** are not tested on devices.
- **Use HTTPS.** A browser gives a page the means to check signatures only over HTTPS, or on your
  own machine. Without them the SDK uses nothing from your site's bundle.

### WebMCP

WebMCP is a proposed standard that browsers are still trying out. The SDK
uses the browser's own where it has it, and otherwise loads the official polyfill. With the
script tag, you add the polyfill's tag yourself.

| What answers the tool call | Tested in                                                |
| -------------------------- | -------------------------------------------------------- |
| The official polyfill      | Chromium, Firefox and WebKit                             |
| The browser's own WebMCP   | Chromium only, with WebMCP switched on by a command flag |

A journey's link doesn't use WebMCP.

## Agents

**No named agent has been tested yet, so we don't claim support for one.** The tests call a
journey's tool and open its link themselves. That shows the page does what a call or a link asks.
It doesn't show that any agent finds the tool, makes the link or follows a
brief.

### Browser tools that agents use

Many agents reach a browser through a separate tool. We called the journeys of a small test
shop for car insurance through two of them ourselves, on December 23, 2026, with Chromium 159 and its own WebMCP switched on. No model
chose the calls, so this says nothing about how an agent behaves.

| Tool                       | What happened                                                                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome DevTools MCP 1.17.0 | Each page's journey was listed and performed, and it stopped at every confirmation. One result was lost, for the reason below.                       |
| Playwright MCP 0.0.88      | Each page's journey was listed and performed, and it stopped at every confirmation. The payment that ends the last journey was not made in this run. |

- **A frame that loads during a call can hide the result.** Chromium then sends its debugging
  clients an empty or failed answer as well as the real one, and usually first. It happens without StepHook too. The
  journey itself goes on, and calling the tool again gives its state. It affected Chrome DevTools
  MCP, and not Playwright MCP or a call made in the page.
- **When a journey loads a new page, the first call gets no result.** The page that was
  answering is gone. Calling the tool again on the new page goes on with the same run.

When an agent is tried, it is listed here with its version, the date and what happened. To try one
yourself, start from the
[`brief-agent-check` example](https://github.com/stephook/stephook-js/tree/main/examples/brief-agent-check).

## Your server and your tests

| Part                                                   | Tested with     | Declared minimum |
| ------------------------------------------------------ | --------------- | ---------------- |
| `brief()` from `@stephook/sdk/server`                  | Node 26         | None             |
| The [command line](/cli/), `stephook`                  | Node 26         | Node 22.18       |
| [Test helpers](/sdk/testing/), `@stephook/sdk/testing` | Playwright 1.65 | Playwright 1.50  |

## Versions and support

All packages follow [semantic versioning](https://semver.org). What a package exports is its
public API.

**Now, before 1.0.** The API is a preview. A breaking change raises the minor version and has an
[upgrade guide](/changelog/upgrade/). Only the latest minor version gets fixes.

**From 1.0.**

- A breaking change needs a new major version.
- When a new major version comes out, the one before it gets fixes for security problems and
  serious bugs for **12 months**.
- Dropping a browser listed as supported on this page, or raising an oldest version, is a breaking
  change. A browser release that its maker no longer updates is not counted.

### How deprecations are announced

From 1.0, before something is removed:

1. A minor version marks it `@deprecated` in the types, so your editor shows it, and says what to
   use instead.
2. The [changelog](/changelog/) and the release on
   [GitHub](https://github.com/stephook/stephook-js/releases) say the same.
3. It goes on working until the next major version at the earliest.

A journey's `intent` is never renamed or removed, because your results are grouped by it.

A script tag stays on the version you pinned. To get fixes, change the version and the
hash together.

## Telling agents from people

Every event says who the SDK takes the visitor to be, in its `agent` field. That is an estimate,
with one exception: a run that an agent drove through a journey's tool has the `channel`
`webmcp`, and that is exact.

| Class          | What it means                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `signed`       | The agent proved who it is with a signature. Only a server can check one, so the page never says it. |
| `declared`     | The agent says it is one: its user agent names it, or it called a journey's tool.                    |
| `likely_agent` | The browser says it is automated, or input arrived in two machine-like ways.                         |
| `human`        | None of those.                                                                                       |

When an agent names itself in its user agent, `agentName` holds that name. It is the agent's own
word, and nothing checks it.

### The signals

The SDK reads signals that the browser gives anyway. It never sets a trap, never blocks anyone and
never changes the page, and it keeps no value anyone typed: it only notes that a signal fired.

| Signal                | Fires when                                                    | Counts as                   |
| --------------------- | ------------------------------------------------------------- | --------------------------- |
| `webmcp_call`         | An agent called a journey's tool.                             | `declared`                  |
| `agent_user_agent`    | The user agent holds a token agents use to name themselves.   | `declared`                  |
| `webdriver`           | The browser says it is driven by automation.                  | `likely_agent`              |
| `automation_globals`  | The page has globals that automation drivers leave.           | `likely_agent`              |
| `headless_user_agent` | The user agent says the browser is headless.                  | `likely_agent`              |
| `untrusted_events`    | An event came from a script, not from the person's own input. | `likely_agent` with another |
| `no_pointer_movement` | A click landed somewhere with no pointer moved or pressed.    | `likely_agent` with another |
| `instant_fill`        | A text field changed with no key pressed and nothing pasted.  | `likely_agent` with another |
| `machine_typing`      | Keys came faster than people type.                            | `likely_agent` with another |

The last four count only in pairs. One alone is common in people's own sessions: a keyboard or
screen-reader user, the browser's autofill, dictation, or a script of the site's own each trips one
of them. A click from the keyboard or from assistive technology never counts as a click without a
pointer. What the SDK fills in or presses itself, such as the values of a link, is no signal: a person
who opens a link stays `human`.

`run_ended` lists the signals that had fired in the visit by then, in `agentSignals`, so the
classes can be checked against real sessions.

### How far to trust it

Most browsing agents look like a person inside the page today, so many of them are counted as
`human`. Read every split by `agent` as an estimate, and treat `webmcp` runs as the only exact
count of agents.
