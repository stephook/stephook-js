---
title: What runs where
description: The parts of StepHook in your page, on your server and in StepHook's cloud, what each one trusts, and what is built today.
draft: true
sidebar:
  order: 1.2
---

StepHook has parts in three places: your page, your server, and StepHook's cloud. StepHook serves
data to your page, never code, and it never changes what a visitor sees.

```text
 Your build or a public npm CDN          StepHook's cloud
 ──────────────────────────────          ──────────────────────────────────────────
  @stephook/sdk (code you choose)         Dashboard: elements, journeys, catalogs,
              │                           briefs, settings, results
              ▼                                        │ publish (signs the bundle)
 ┌───────────── Your page ──────────────┐              ▼
 │ markers on your elements             │   signed site bundle (JSON) ──────────┐
 │ SDK: observer, perform, link and     │◀── fetched, signatures checked ───────┘
 │      WebMCP adapters                 │
 │                                      │── journey events ──▶ event ingest ──▶ results
 └──────────────────────────────────────┘                          │
                                                                    └──▶ PostHog, Amplitude
 ┌──────────── Your server ─────────────┐                               (if you set them up)
 │ one route that serves your briefs    │◀── brief text ── StepHook
 └──────────────────────────────────────┘
```

## In your page

Everything that runs on your page is code you chose and can read.

- **Markers.** `data-stephook-key` and `data-stephook-value` attributes on your elements. They are
  the only part of a journey in your code. See [markers](/sdk/markers/).
- **The SDK.** `@stephook/sdk/browser`, bundled into your build, or the one-file build loaded from
  a public npm CDN with a pinned version and a Subresource Integrity hash. StepHook doesn't host
  it. See [install](/get-started/install/) and [the script tag](/get-started/script-tag/).
- **What the SDK runs:** the [observer](/sdk/observer/), which follows each run whoever acts;
  [`perform`](/sdk/perform/), which fills and clicks your marked elements; and the ways in over it,
  the [link](/sdk/links/) adapter and the WebMCP adapter. Each way in is a file of its own, loaded
  only when a journey uses it.

The SDK shows no interface of its own on your site, adds no text for agents, and acts only on the
element a step names.

## On your server

- **One route serves your briefs**, with `brief()` from `@stephook/sdk/server`. It fetches the
  brief's text from StepHook, caches it, and answers on your own domain. See
  [serve your briefs](/sdk/serve-briefs/).
- **In CI**, `npx stephook pull` writes the bundle to a file that is never committed, and
  [`stephook check`](/cli/check/) fails a build that removes a marker a live journey uses. Tests can
  perform journeys through `@stephook/sdk/testing`.

## In StepHook's cloud

- **The dashboard** is where your product team writes journeys, catalogs and briefs on the markers
  your developers registered, sets what changes without a release, and sees results.
- **Publishing** signs the site bundle and serves it, with the briefs, from StepHook's CDN.
- **Event ingest** takes batches of journey events from your pages, and keeps only those from your
  site's allowed hosts. Results by journey and version are built from them, and StepHook can pass
  the events on to PostHog or Amplitude.

Each organization's data stays in the region it chose at sign-up.

## Trust boundaries

| Crossing                  | What crosses               | What protects it                                                                                 |
| ------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| npm or a CDN to your page | The SDK's code             | You pin the version; the script tag carries an SRI hash                                          |
| StepHook to your page     | The site bundle: data only | Two signatures, checked in the browser with keys that ship in the SDK; the bundle names its site |
| Your page to StepHook     | Journey events             | No typed or displayed values; only listed fields; nothing sent without a site key                |
| StepHook to your server   | Brief text                 | Your route serves it on your domain; StepHook renders it from a fixed template                   |
| An agent to your page     | Arguments for a journey    | Checked against the journey's schemas; only your visible page is used; every confirmation waits  |

See the [security model](/security/model/) for the detail.

## What is built today

- **Built and on npm:** the SDK (`@stephook/sdk`, with `/browser`, `/server` and `/testing`), the
  protocol package and the CLI.
- **Built in StepHook:** the dashboard's element, journey, catalog and brief editors, results by
  version with traces of failed runs, members and roles, event ingest and the exports to PostHog
  and Amplitude.
- **Being built:** publishing, which signs the bundle and serves it and the briefs. Until it ships,
  pages get journeys only from a local bundle, in development and in tests.
