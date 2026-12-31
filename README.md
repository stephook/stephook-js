<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/docs-theme/assets/logo-dark.svg" />
  <img src="apps/docs-theme/assets/logo-light.svg" alt="StepHook" width="240" />
</picture>

[![npm version](https://img.shields.io/npm/v/%40stephook%2Fsdk?label=%40stephook%2Fsdk)](https://www.npmjs.com/package/@stephook/sdk)
[![CI](https://github.com/stephook/stephook-js/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/stephook/stephook-js/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Size: at most 20 kB gzipped](https://img.shields.io/badge/gzipped-at_most_20_kB-blue)](packages/sdk/.size-limit.json)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/stephook/stephook-js/badge)](https://scorecard.dev/viewer/?uri=github.com/stephook/stephook-js)

**StepHook lets a product team build tools for chatbots and AI agents out of the website they already
have, and change them without a release.** You mark the elements a task uses, once. Your product team
builds the tools on those marks.

This repository has the open-source SDK, command line and journey format. They are in preview:
0.x, and may change before 1.0.

## How it works

**1. Mark your elements.** Add `data-stephook` to the controls a task uses. Visitors see no
difference.

```html
<form data-stephook="visit-form">
  <label>Day <input type="date" name="day" data-stephook="day" /></label>
  <label>
    Service
    <select name="service" data-stephook="service">
      <option value="">Choose one</option>
      <option value="tyres">Tyres</option>
      <option value="full-service">Full service</option>
    </select>
  </label>
  <button data-stephook="book">Book</button>
</form>
```

**2. Start the SDK** with your site key.

```ts
import { stephook } from '@stephook/sdk/browser';

stephook.init({ siteKey: 'YOUR_SITE_KEY' });
```

**3. Your product team builds the journey** from those markers in the StepHook dashboard: fill the
day, choose the service, stop at Book. No journey is written in your code.

**4. A chatbot or agent calls it as a tool.** Your own chatbot gets the page's tools as plain
JavaScript. The call fills the page in and stops at your own Book button, for the person to check
and press.

```ts
const tools = await stephook.tools(); // for your model: names, descriptions and input schemas
const answer = await stephook.callTool('book_visit', { day: '2027-03-01', service: 'tyres' });
// { status: 'waiting_for_confirmation', … }

// Once the person has pressed Book. It changes nothing, so the model can ask as often as it likes.
await stephook.callTool('book_visit_status', {});
// { status: 'completed', goal: 'met', … }
```

With a switch in StepHook, the browser's agent gets the same tool through
[WebMCP](https://webmachinelearning.github.io/webmcp/), a proposed standard for page tools. That part
is experimental.

## Install

With npm:

```sh
npm i @stephook/sdk
```

Or with a script tag, which starts the SDK by itself, so you skip step 2:

```html
<script
  src="https://cdn.jsdelivr.net/npm/@stephook/sdk@0.14.1/dist/browser.global.js"
  integrity="sha384-Ol3gLMW6Jpnw+3C8D99Nx+RcV8Wuk9W3MjtMhG30blyHGmmU7Gw5zxeDRNlTVb8Q"
  crossorigin="anonymous"
  data-site-key="YOUR_SITE_KEY"
></script>
```

## Try it with no account

Ask your coding agent, in your project:

```text
Run `npx stephook@latest guide` and follow it.
```

It adds the markers with you, writes a journey, and runs it on your own page on `localhost`. The
journey is a draft on your machine: visitors get nothing. You can
[use the same commands yourself](https://docs.stephook.com/cli/drafts/).

When you want your product team to have it, get a free site key. `link` uploads your drafts, switched
off, for the team to review and publish:

```sh
npx stephook login     # sign in or sign up, and add your site
npx stephook link      # puts your site key in stephook.config.ts, and uploads your drafts
npx stephook register  # reports your markers when they change
```

## What your product team can change without a release

- Which tasks agents can do on your site, and the steps of each.
- The name and description agents read.
- Whether a journey is on, and whether it is a WebMCP tool too.

They also see which runs reach their goal and where the others stop, so they know what to fix next.

## What StepHook never does

- **Change what visitors see.** It adds no text, dialog or widget to your page.
- **Go around your page.** A journey uses the same controls a person does, and stops wherever you
  ask for a confirmation.
- **Send code to your page.** StepHook serves signed data. The code is this SDK, at the version you
  chose.
- **Collect what people type.** Events say which step a run reached, never the values typed.

## Learn more

- [Your first journey](https://docs.stephook.com/get-started/first-journey/): the quickstart, from an
  empty project to a tool that fills your page.
- [Concepts](https://docs.stephook.com/get-started/concepts/): markers, journeys, steps and tools.
- [Tools for your own chatbot](https://docs.stephook.com/sdk/chatbot/): `stephook.tools()` in full.
- [Check journeys against your code](https://docs.stephook.com/cli/check/): fail CI when a live
  journey uses a marker your code no longer has.
- [Test a journey with Playwright](https://docs.stephook.com/sdk/testing/): no model and no network
  call to StepHook.
- [Browsers and agents](https://docs.stephook.com/reference/browsers-and-agents/): what is tested
  and what isn't yet, and how long a version is supported.
- [Examples](examples): plain HTML, Vite and Next.js.

## Packages

| Package                                   | What it is                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| [`@stephook/sdk`](packages/sdk)           | Runs journeys on your page and gives your chatbot its tools; tests journeys. |
| [`@stephook/cli`](packages/cli)           | The command line: set up, register markers, check them in CI.                |
| [`stephook`](packages/stephook)           | The short name of the CLI, so `npx stephook` works.                          |
| [`@stephook/protocol`](packages/protocol) | The journey format: types, JSON Schema and validator.                        |

The docs site is in [`apps/docs`](apps/docs).

## Contributing

You need Node 26 (see `.nvmrc`) and pnpm.

```sh
pnpm install
pnpm build
pnpm test
```

The [roadmap](ROADMAP.md) says what is planned, and what isn't.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request, and
[SECURITY.md](SECURITY.md) to report a vulnerability.

## License

[Apache-2.0](LICENSE)
