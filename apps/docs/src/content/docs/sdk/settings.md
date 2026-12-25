---
title: Settings and the site bundle
description: The signed bundle StepHook serves your pages, what settings change without a release, the saved copy, and what happens with no bundle at all.
sidebar:
  order: 6
---

With a site key, the SDK gets everything about your journeys from one file that StepHook serves:
the site bundle. Your code holds none of it, so your product team changes journeys without a
release of your app.

## What the bundle holds

- The published **journeys**, and the **catalogs** and **briefs** that go with them.
- The **settings**: what your product team changes about journeys without changing their steps.
- The **allowed hosts**: the addresses your site runs on.
- What is **stopped**: a single journey, or the whole site.

StepHook signs the bundle when your team publishes. The SDK checks the signature before it uses a
bundle, and refuses one that doesn't check out, or one meant for another site, with a
`settings_rejected` [event](/sdk/events/). The bundle in use stays.

## What settings change

| Setting              | What it does                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Switched on or off   | A journey that is off is neither offered nor followed.                                     |
| Ways in              | Replaces the journey's `expose`: offered by link, to WebMCP, both or neither.              |
| Name and description | Replaces the words agents read about the journey's tool. No other text exists.             |
| Confirmations        | Marks a single [confirmation](/sdk/confirmation/) as required or not.                      |
| Link shape           | Whether links to journeys are written as `#` fragments or for a site that routes with `#`. |

A run keeps the settings it started on, over every page it crosses. A change applies to runs that
start after it.

## Stopping

Your product team can stop one journey, or every journey on the site, from the dashboard. A page
then offers nothing and follows nothing for what is stopped. StepHook can also stop every journey
on every site at once, with a small flag file the SDK reads on each page. When that flag can't be
read, the SDK goes by the last answer this browser saw.

A page whose host isn't in the bundle's allowed hosts runs no journey at all, so a copy of your
site somewhere else can't use your journeys. Pages on your own machine, such as `localhost`, are
always allowed.

## The saved copy

The SDK saves the bundle in the browser with its signature, so the next page can start from it
before StepHook answers. Any script on your site can write to that storage, so until the
signature of the saved copy is checked, the copy can only stop journeys, never start or change
one. Once it checks out, it is used as it is, and the bundle StepHook serves replaces it when it
arrives.

## With no bundle

When the SDK has neither a bundle from StepHook nor a saved copy, such as on a first visit while
StepHook can't be reached, it offers nothing and follows nothing. Your page works as it always
does: StepHook never changes it, so there is nothing to undo.

Without a site key, the SDK asks StepHook for nothing. Only on a page on your own machine, it asks
[`stephook dev`](/cli/dev/) for your drafts. See [working without an account](/guides/offline/).

## Locally and in CI

To run your journeys before they go live, pull the bundle with `npx stephook pull`, or
`pull --drafts` for drafts with every journey switched on. The copy is kept in your home folder, never
in your repository: pull it again in each CI run. [`stephook dev`](/cli/dev/) serves it to pages on
your own machine, and [`stephook check`](/cli/check/) checks it against your markers.
See [testing journeys in CI](/guides/test-in-ci/).
