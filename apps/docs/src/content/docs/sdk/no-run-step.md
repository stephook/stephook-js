---
title: Why a journey has no step that runs code
description: A journey can only do what a person can do on the page. What that costs, and what to do instead.
sidebar:
  order: 5
---

import { Code } from '@astrojs/starlight/components';
import readPrice from '../../../samples/read-price.journey.json?raw';
import reportResponse from '../../../samples/report-response.journey.json?raw';

A journey is a list of steps on your visible page. The product team builds it in StepHook, and your
team adds the `data-stephook-key` markers its steps point at. It has no step that runs a function,
and there won't be one.

If you've written WebMCP tools by hand, you may look for a way to call a function or an API from a
tool. This page says why you can't, what that costs, and what to do instead.

## The guarantee

Every WebMCP tool StepHook registers is the visible page, step by step. An agent can do nothing
through one of these tools that a person couldn't do on the page.

That gives you:

- **One behaviour, whoever drives.** A person, a browsing agent and a WebMCP tool all take the same
  path through the same page.
- **Nothing hidden.** Every step is something StepHook's observer can see, so each run has an
  outcome you can look at.
- **An answer to a fair objection.** Critics of tools that run their own code say the tool and the
  page drift apart. Here they can't, because the tool is the page. This is our answer to that
  objection. It isn't a claim that anyone else endorses StepHook.

## What it costs

A tool can't run arbitrary functions or cause side effects the page doesn't show. If that is a
dealbreaker, use WebMCP directly. StepHook isn't for that use.

## The step kinds

A journey is built from seven kinds of step: `fill`, `click`, `choose`, `waitFor`, `confirm`,
`branch` and `read`. A journey describes the path to a goal. It never says who walks it, and it has
no step that hands over to someone else.

## Return a value without code

Two things return values without running code.

The `read` step returns what the page shows. The element has to be visible, so a person sees the
same value.

<Code code={readPrice} lang="json" title="read-price.journey.json" />

The goal can report named fields of the response that the page triggered. Nothing else leaves the
page.

<Code code={reportResponse} lang="json" title="report-response.journey.json" />

## Run a journey from a test

`perform(args)` is a function the SDK calls when a link opens a journey or an agent calls its WebMCP
tool. Your application code never calls it. A test can call it, through the helper in
`@stephook/sdk/testing`. It is not code you put in a journey, and it goes through the same observer and
the same confirmation as any other run.

## Make a custom widget work

A step can operate a native control or a standard ARIA pattern: a combobox, a listbox with options,
a dialog. Put a `data-stephook-key` marker on each part a step uses. If a part can't be operated
that way, fix its markup. Until then, leave that part out of the journey.

## Actions with no page behind them

Some actions have no interface at all. Those belong in a backend MCP server, which is a different
product. StepHook doesn't build one or bridge to one.

## A note on words

Pages for product teams call a journey an action. When a journey is offered to agents through
WebMCP, WebMCP calls it a tool.
