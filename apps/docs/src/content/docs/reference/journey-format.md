---
title: Journey format
description: Every field of a journey, and of each kind of step.
sidebar:
  order: 1
---

<!-- Generated from the journey format by scripts/build-journey-format.mjs. Do not edit this page by hand. -->

A journey is data: a JSON file that says what a task on your site is, step by step. It holds no
code. The product team builds it in StepHook, and your pages carry the markers it points at.

This page lists version 0 of the journey format. It is generated from the JSON Schema that
`@stephook/protocol` publishes as `journey.v0.json`, which is also what StepHook checks a
journey against. A journey with a field that is not listed here is refused.

## A journey

| Field    |          | Holds                                | What it says                                                                                                                                                                                         |
| -------- | -------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`     | Required | A name                               | Never changes once published.                                                                                                                                                                        |
| `intent` | Required | An intent                            |                                                                                                                                                                                                      |
| `title`  | Optional | Text                                 | A short name for people. Never the tool name.                                                                                                                                                        |
| `tool`   | Optional | An object with `name`, `description` | How agents find and call the journey as a tool. Needed when expose lists an adapter.                                                                                                                 |
| `expose` | Optional | A list of: `webmcp`, `url`           | The adapters that offer the journey as a tool. Defaults to none: the journey is observed only.                                                                                                       |
| `start`  | Optional | A name                               | The path of the page the journey starts on, such as /book. A * stands for one segment. Needed when expose lists url. With it, agents are offered the tool only on this page and while a run goes on. |
| `goal`   | Required | An object with `start`, `done`       |                                                                                                                                                                                                      |
| `steps`  | Required | A list of: A step                    |                                                                                                                                                                                                      |

## The goal

What the journey is for, and how a run is told to have met it.

| Field   |          | Holds                                                 | What it says |
| ------- | -------- | ----------------------------------------------------- | ------------ |
| `start` | Required | An object with `marker`                               |              |
| `done`  | Required | An object with `marker`, or An object with `response` |              |

`done` is one of two shapes. A marker that appears on the page:

| Field    |          | Holds  | What it says                                |
| -------- | -------- | ------ | ------------------------------------------- |
| `marker` | Required | A name | The value of a data-stephook-key attribute. |

Or a response the site's server gives:

| Field    |          | Holds                                                               | What it says                                                                                |
| -------- | -------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `url`    | Required | Text                                                                |                                                                                             |
| `method` | Optional | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`                             |                                                                                             |
| `status` | Optional | A whole number                                                      |                                                                                             |
| `match`  | Optional | An object with `path`, `exists`, or An object with `path`, `equals` |                                                                                             |
| `report` | Optional | A list of: Text                                                     | Fields of the response to send with the run: each a single value, such as an id. At most 8. |

## Steps

A step has exactly one of these kinds, and the fields beside it.

### `fill`

Type into the marked field.

| Field      |          | Holds                                    | What it says                                                                                                                                        |
| ---------- | -------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fill`     | Required | A name, or An object with `key`, `value` | Type into the marked field.                                                                                                                         |
| `schema`   | Required | A JSON Schema                            |                                                                                                                                                     |
| `optional` | Optional | `true` or `false`                        |                                                                                                                                                     |
| `variable` | Optional | A name                                   | The name of a variable the page sets with stephook.setVariable. The step takes its value and is not an argument: a link's value for it is left out. |
| `override` | Optional | `true` or `false`                        | With variable: a link or an agent may give another value, and theirs is then used.                                                                  |
| `id`       | Optional | A name                                   | Names the step.                                                                                                                                     |
| `timeout`  | Optional | A whole number                           |                                                                                                                                                     |
| `maxGap`   | Optional | A whole number                           | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind.                              |

### `choose`

Pick from the marked list.

| Field      |          | Holds                                    | What it says                                                                                                                                        |
| ---------- | -------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `choose`   | Required | A name, or An object with `key`, `value` | Pick from the marked list.                                                                                                                          |
| `from`     | Optional | A name                                   | The id of a catalog. The argument is the public id of one of its items, and the option picked is the one whose data-stephook-value is that id.      |
| `schema`   | Required | A JSON Schema                            |                                                                                                                                                     |
| `optional` | Optional | `true` or `false`                        |                                                                                                                                                     |
| `variable` | Optional | A name                                   | The name of a variable the page sets with stephook.setVariable. The step takes its value and is not an argument: a link's value for it is left out. |
| `override` | Optional | `true` or `false`                        | With variable: a link or an agent may give another value, and theirs is then used.                                                                  |
| `id`       | Optional | A name                                   | Names the step.                                                                                                                                     |
| `timeout`  | Optional | A whole number                           |                                                                                                                                                     |
| `maxGap`   | Optional | A whole number                           | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind.                              |

### `click`

Click the marked element.

| Field     |          | Holds                                    | What it says                                                                                                           |
| --------- | -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `click`   | Required | A name, or An object with `key`, `value` | Click the marked element.                                                                                              |
| `id`      | Optional | A name                                   | Names the step.                                                                                                        |
| `timeout` | Optional | A whole number                           |                                                                                                                        |
| `maxGap`  | Optional | A whole number                           | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind. |

### `waitFor`

| Field     |          | Holds                                                             | What it says                                                                                                           |
| --------- | -------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `waitFor` | Required | A name, or An object with `key`, `value`, or An object with `url` |                                                                                                                        |
| `id`      | Optional | A name                                                            | Names the step.                                                                                                        |
| `timeout` | Optional | A whole number                                                    |                                                                                                                        |
| `maxGap`  | Optional | A whole number                                                    | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind. |

### `confirm`

The user approves on the site's own control with this marker.

| Field      |          | Holds                                    | What it says                                                                                                                                 |
| ---------- | -------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `confirm`  | Required | A name, or An object with `key`, `value` | The user approves on the site's own control with this marker.                                                                                |
| `required` | Optional | `true` or `false`                        |                                                                                                                                              |
| `level`    | Optional | `ask`, `passkey`, `out-of-band`          | How the site's control confirms. Defaults to ask.                                                                                            |
| `approved` | Optional | A name                                   | With level out-of-band: the marker of the element the site shows once the user has approved elsewhere. The step is approved when it appears. |
| `id`       | Optional | A name                                   | Names the step.                                                                                                                              |
| `timeout`  | Optional | A whole number                           |                                                                                                                                              |
| `maxGap`   | Optional | A whole number                           | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind.                       |

### `branch`

Run the steps of the first marker to appear.

| Field     |          | Holds                                     | What it says                                                                                                           |
| --------- | -------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `branch`  | Required | A list of: An object with `when`, `steps` | Run the steps of the first marker to appear.                                                                           |
| `id`      | Optional | A name                                    | Names the step.                                                                                                        |
| `timeout` | Optional | A whole number                            |                                                                                                                        |
| `maxGap`  | Optional | A whole number                            | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind. |

### `read`

Return the marked visible element's value to the caller.

| Field      |          | Holds                                    | What it says                                                                                                           |
| ---------- | -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `read`     | Required | A name, or An object with `key`, `value` | Return the marked visible element's value to the caller.                                                               |
| `schema`   | Optional | A JSON Schema                            |                                                                                                                        |
| `optional` | Optional | `true` or `false`                        |                                                                                                                        |
| `id`       | Optional | A name                                   | Names the step.                                                                                                        |
| `timeout`  | Optional | A whole number                           |                                                                                                                        |
| `maxGap`   | Optional | A whole number                           | Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind. |

## Names that stay

A released field name, and the values a field may hold, are never renamed or removed. The format
is `v0` and will change before 1.0.
