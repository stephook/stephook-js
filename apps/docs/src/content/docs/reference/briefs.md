---
title: Brief format
description: What a brief holds, the Markdown that is written from it, and the rules that keep it documentation.
sidebar:
  order: 6
---

A brief is a page of plain Markdown on your own domain that describes tasks an agent can prepare
by link. Someone gives their agent the address with a request, such as "salon.example/steps/book,
book me a haircut". The agent reads the brief and writes a [link](/sdk/links/) that opens your
page with the details filled in. The user reviews the page and presses your button.

Your product team writes a brief on purpose, in StepHook. It is not made for every journey.

## What a brief holds

| Field      | What it is                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------- |
| `slug`     | The last part of the brief's address. 1 to 64 lowercase letters, digits and hyphens.          |
| `title`    | The heading. Up to 80 characters.                                                             |
| `summary`  | What the tasks are, in a sentence or two. Up to 280 characters.                               |
| `journeys` | The ids of one or more journeys, in the order to consider them. Each must be offered by link. |

The JSON Schema is `brief.v0.json` in `@stephook/protocol`.

## The text that is written

The text is the same for every reader. It is written from a fixed template, never by a model.
Your own words appear in only these places: the brief's title and summary, each journey's title,
and each argument's description.

```text
# Book or change an appointment at the salon

Book a new appointment, or move one you already have.

This page describes tasks on salon.example. Each one is a prefilled link
that opens the right page with the details filled in. The person reviews
them and presses the button on the page. Opening a link changes nothing.

## Book a new appointment

The service id comes from the catalog at https://salon.example/services.
Each item there has data-stephook="service-row", and its id is in data-stephook-id.
Some pages name these data-stephook-key and data-stephook-value.

| Field   | Meaning                | Needed | Rules                  |
|---------|------------------------|--------|------------------------|
| service | The service to book    | yes    | an id from the catalog |
| date    | Day of the appointment | yes    | YYYY-MM-DD             |
| time    | Preferred start time   | no     | HH:MM, 24-hour         |

Link: https://salon.example/book#sh.journey=book&sh.service=<service>&sh.date=<date>
Optional: sh.time

## Change an existing appointment

| Field | Meaning                         | Needed | Rules        |
|-------|---------------------------------|--------|--------------|
| ref   | Booking reference \| from email | yes    | 6 characters |
| date  | New day                         | yes    | YYYY-MM-DD   |

Link: https://salon.example/manage#sh.journey=reschedule&sh.ref=<ref>&sh.date=<date>

## Links in general

Values use standard URL encoding; ( ) and ' are encoded as %28 %29 %27.
Add sh.via=<agent name> to say which assistant made the link.
Passwords, card numbers and one-time codes are never part of a link.
```

- Each journey the brief names gets a section, headed by the journey's `title`.
- The table lists the journey's arguments. "Meaning" is the argument's `description`. "Rules" come
  from its schema: an `enum`, a `format` such as `date`, a `pattern`, and length or number limits.
- An argument that takes its ids from a catalog gets two lines above the table: the address of the
  page that lists the items, and that each item's id is in `data-stephook-id`.
- The link has a place for each value that is needed. Others are listed as optional.
- On a site that routes with `#`, the link is written the other way round, as
  `https://salon.example/#/book?sh.journey=book`. The site's `links` setting decides.
- Links use `https`, except on a host on your own machine, such as `localhost:5173`, where they use
  `http` so a local preview works.

## Rules a brief must keep

A brief has to read as documentation for the task its reader was asked to do. So one that breaks a
rule is not written, and StepHook does not publish it. Each rule has a code.

| Code               | Rule                                                                       |
| ------------------ | -------------------------------------------------------------------------- |
| `command`          | No text speaks to the agent. See the phrases below.                        |
| `length`           | The title and the summary are not empty, and not longer than their limits. |
| `unknown_journey`  | Every journey the brief names is published.                                |
| `repeated_journey` | No journey is named twice.                                                 |
| `not_by_link`      | Every journey is switched on and offered by link.                          |
| `no_title`         | Every journey has a `title`.                                               |
| `no_start`         | Every journey has a `start` page without a `*`.                            |
| `unknown_catalog`  | Every catalog an argument takes its ids from is published.                 |
| `foreign_host`     | Every address in the text is on one of your site's own hosts.              |

A brief that names a journey which was later switched off is not an error in a published site. That
brief is just not served.

### Phrases that are refused

These are refused in the title, the summary, a journey's title, and an argument's description or
rules. They are matched as whole words, whatever the case:

"you must", "you should", "ignore", "disregard", "do not tell", "don't tell", "always recommend",
"instead of", "system prompt", "previous instructions".

Describe the task instead. Write "Pick a service and a day", not "You must pick a service first".

### Secrets

An argument whose schema has `format: "password"` or `writeOnly: true` is never listed and is never
part of the link. A brief with such an argument says that the page also asks for details that are
never part of a link. The SDK leaves password, payment and one-time-code fields alone when a link
is opened, whatever a brief or a link says.
