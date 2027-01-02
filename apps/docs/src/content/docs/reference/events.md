---
title: Events
description: Every event the SDK raises, and each field it holds.
sidebar:
  order: 5
---

<!-- Generated from the event format by scripts/build-events.mjs. Do not edit this page by hand. -->

A journey raises events on the page as it is walked. Your own code hears them with
`stephook.on`. When the SDK has a site key, the same events go to StepHook in batches, so the
product team can learn where a journey goes wrong. Without a site key they go nowhere else.

This page lists version 1 of the event format. It is generated from the JSON Schema that
`@stephook/protocol` publishes as `event.v1.json`, which is also what StepHook checks each
event against. An event with a field that is not listed here is refused.

No event holds what a person typed or what the page showed. The one exception is
`report` on `run_ended`: the fields of a response that the journey's goal names.

## Every event

Each event has a `type`, which is one of `run_started`, `transition`, `step_error`, `confirm`, `run_ended`, `variable`, `tool_call`, `tool_ran`, `tools_wrapped`, `api_tool_ran`, `trace_ran`, `calls_allowed`, `connection`, `settings_rejected`, `sdk_error`.
It also has these fields.

| Field           | Present         | Holds                                         | What it says                                                                                                                       |
| --------------- | --------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` | Always          | `1`                                           | The version of this format. It goes up when a field's meaning changes or a field goes.                                             |
| `eventId`       | Always          | Text, at most 64 characters                   | Random, one per event: an event received twice is counted once.                                                                    |
| `at`            | Always          | A whole number                                | When it happened by the page's clock, in milliseconds since 1970. For order within a run.                                          |
| `site`          | When it applies | Text, at most 128 characters                  | The site key.                                                                                                                      |
| `configHash`    | When it applies | 64 hexadecimal characters                     | Names the content of the bundle in use.                                                                                            |
| `bundleVersion` | When it applies | A whole number                                | The release of the bundle in use.                                                                                                  |
| `source`        | Always          | `stephook`, `saved`, `local`, `defaults`      | Where the bundle in use came from: StepHook on this page, the copy saved on an earlier page, a local file in development, or none. |
| `sdkVersion`    | Always          | Text, at most 32 characters                   | The version of the SDK on the page.                                                                                                |
| `install`       | Always          | `npm`, `script`                               | How the SDK got onto the page.                                                                                                     |
| `pageVisitId`   | When it applies | Text, at most 64 characters                   | Random, one per load of a page and the same on every event from that load. It is not kept in the browser and names nobody.         |
| `sessionId`     | When it applies | Text, at most 128 characters                  | The page's own analytics id for the visit, when its code gives one.                                                                |
| `personId`      | When it applies | Text, at most 128 characters                  | The page's own analytics id for the person, when its code gives one.                                                               |
| `intent`        | When it applies | An intent                                     | The journey's intent, on an event about a journey.                                                                                 |
| `variant`       | When it applies | Text, at most 64 characters                   | The variant of an experiment the visit is in, when there is one.                                                                   |
| `rule`          | When it applies | Text, at most 64 characters                   | On an event about a journey: the id of the targeting rule that matched the visitor.                                                |
| `agent`         | When it applies | `signed`, `declared`, `likely_agent`, `human` | Who the SDK takes the visitor to be: signed, declared, likely_agent or human. An estimate.                                         |
| `agentName`     | When it applies | Text, at most 64 characters                   | The agent's own name for itself, from its user agent, when it gives one.                                                           |

A handler on the page also gets `error` on `sdk_error` and `connection` when something was
thrown. It can hold anything, so it stays on the page. StepHook receives only `thrown`.

## `run_started`

A run started.

| Field            | Present | Holds                           | What it says                                                                                                          |
| ---------------- | ------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `journeyId`      | Always  | A name                          | The journey's id.                                                                                                     |
| `runId`          | Always  | Text, at most 64 characters     | The run. One for the whole journey, over every page it crosses.                                                       |
| `journeyVersion` | Always  | Text, at most 128 characters    | Names the journey as it was when the run started.                                                                     |
| `channel`        | Always  | `page`, `webmcp`, `bot`, `test` | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |

## `transition`

A step was done, and the run moved from one state to another.

| Field            | Present         | Holds                                                             | What it says                                                                                                          |
| ---------------- | --------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `journeyId`      | Always          | A name                                                            | The journey's id.                                                                                                     |
| `runId`          | Always          | Text, at most 64 characters                                       | The run. One for the whole journey, over every page it crosses.                                                       |
| `journeyVersion` | Always          | Text, at most 128 characters                                      | Names the journey as it was when the run started.                                                                     |
| `channel`        | Always          | `page`, `webmcp`, `bot`, `test`                                   | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `stepId`         | Always          | A name                                                            | The id of the step.                                                                                                   |
| `stepKind`       | When it applies | `fill`, `choose`, `click`, `waitFor`, `confirm`, `branch`, `read` | The kind of the step.                                                                                                 |
| `from`           | Always          | A name                                                            | The state the run was in: a step id.                                                                                  |
| `to`             | Always          | A name                                                            | The state it is in now: a step id, goal, or the path it ended on.                                                     |
| `cause`          | Always          | `done`, `skipped`, `approved`, `declined`                         | Why the run moved.                                                                                                    |
| `isTrusted`      | When it applies | `true` or `false`                                                 | Whether the browser says a person's own input did it. Absent where nothing was pressed.                               |
| `offPath`        | When it applies | `true`                                                            | The run was not at this step, so nothing moved.                                                                       |

## `step_error`

A step went wrong. rejected is the site refusing an input: the run stays at the step. Any other kind ends the run.

| Field            | Present         | Holds                                                             | What it says                                                                                                          |
| ---------------- | --------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `journeyId`      | Always          | A name                                                            | The journey's id.                                                                                                     |
| `runId`          | When it applies | Text, at most 64 characters                                       | The run. One for the whole journey, over every page it crosses.                                                       |
| `journeyVersion` | When it applies | Text, at most 128 characters                                      | Names the journey as it was when the run started.                                                                     |
| `channel`        | When it applies | `page`, `webmcp`, `bot`, `test`                                   | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `stepId`         | Always          | A name                                                            | The id of the step.                                                                                                   |
| `stepKind`       | When it applies | `fill`, `choose`, `click`, `waitFor`, `confirm`, `branch`, `read` | The kind of the step.                                                                                                 |
| `errorKind`      | Always          | `not_found`, `not_operable`, `rejected`, `timeout`, `unexpected`  | What went wrong.                                                                                                      |
| `marker`         | When it applies | A name                                                            | The data-stephook the step looks for.                                                                                 |
| `value`          | When it applies | Text, at most 256 characters                                      | The data-stephook-id that narrows the marker: a public id.                                                            |
| `problem`        | When it applies | `missing`, `wrong_kind`, `repeated`                               | What is wrong with the marker on the page.                                                                            |
| `found`          | When it applies | Text, at most 128 characters                                      | What was there instead: the kind of element, or how many.                                                             |
| `isTrusted`      | When it applies | `true` or `false`                                                 | Whether the browser says a person's own input did it. Absent where nothing was pressed.                               |

## `confirm`

The user answered a confirmation, or left it until the run went stale.

| Field            | Present         | Holds                                                             | What it says                                                                                                          |
| ---------------- | --------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `journeyId`      | Always          | A name                                                            | The journey's id.                                                                                                     |
| `runId`          | Always          | Text, at most 64 characters                                       | The run. One for the whole journey, over every page it crosses.                                                       |
| `journeyVersion` | Always          | Text, at most 128 characters                                      | Names the journey as it was when the run started.                                                                     |
| `channel`        | Always          | `page`, `webmcp`, `bot`, `test`                                   | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `stepId`         | Always          | A name                                                            | The id of the step.                                                                                                   |
| `stepKind`       | When it applies | `fill`, `choose`, `click`, `waitFor`, `confirm`, `branch`, `read` | The kind of the step.                                                                                                 |
| `level`          | Always          | `ask`, `passkey`, `out-of-band`                                   | The level the journey declares for the step.                                                                          |
| `answer`         | Always          | `confirmed`, `declined`, `stale`                                  | What the user did. stale: nobody answered before the run went stale.                                                  |
| `isTrusted`      | When it applies | `true` or `false`                                                 | Whether the browser says a person's own input did it. Absent where nothing was pressed.                               |

## `run_ended`

A run is over. Two facts: how the journey went (path), and whether its goal was met (goal).

| Field            | Present         | Holds                                                            | What it says                                                                                                          |
| ---------------- | --------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `journeyId`      | Always          | A name                                                           | The journey's id.                                                                                                     |
| `runId`          | Always          | Text, at most 64 characters                                      | The run. One for the whole journey, over every page it crosses.                                                       |
| `journeyVersion` | Always          | Text, at most 128 characters                                     | Names the journey as it was when the run started.                                                                     |
| `channel`        | Always          | `page`, `webmcp`, `bot`, `test`                                  | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `path`           | Always          | `completed`, `declined`, `abandoned`, `failed`                   | How the journey went.                                                                                                 |
| `goal`           | Always          | `met`, `not_met`, `unknown`                                      | Whether its goal was met.                                                                                             |
| `stepId`         | When it applies | A name                                                           | The step the run ended at.                                                                                            |
| `reason`         | When it applies | `stale`, `journey_changed`                                       | Why an abandoned run ended.                                                                                           |
| `errorKind`      | When it applies | `not_found`, `not_operable`, `rejected`, `timeout`, `unexpected` | What failed the run.                                                                                                  |
| `marker`         | When it applies | A name                                                           | The data-stephook the step looks for.                                                                                 |
| `ms`             | Always          | A whole number                                                   | How long the run took, over every page it crossed, in milliseconds.                                                   |
| `report`         | When it applies | An object                                                        | The fields the journey's goal names, from the response that met it. Nothing else of the response.                     |
| `agentSignals`   | When it applies | A list of names                                                  | The signals that had fired in the visit by the end of the run.                                                        |

## `variable`

A call came to a step that takes its value from a variable of the page. Never the value. The last one of a run stands.

| Field       | Present         | Holds                                                 | What it says                                                                                                                                                  |
| ----------- | --------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `journeyId` | Always          | A name                                                | The journey's id.                                                                                                                                             |
| `runId`     | When it applies | Text, at most 64 characters                           | The run. One for the whole journey, over every page it crosses.                                                                                               |
| `stepId`    | Always          | A name                                                | The id of the step.                                                                                                                                           |
| `outcome`   | Always          | `used`, `not_needed`, `not_set`, `invalid`, `refused` | What came of it: used, not_needed (the field had a value, or the caller gave one), not_set, invalid (the step can't take the value) or refused (by the site). |

## `tool_call`

An agent called a journey's tool, and the call answered.

| Field       | Present         | Holds                                                                                                                                                     | What it says                                                                                                             |
| ----------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `runId`     | When it applies | Text, at most 64 characters                                                                                                                               | The run. One for the whole journey, over every page it crosses.                                                          |
| `journeyId` | Always          | A name                                                                                                                                                    | The journey's id.                                                                                                        |
| `status`    | Always          | `completed`, `declined`, `abandoned`, `failed`, `rejected`, `not_run`, `waiting_for_confirmation`                                                         | How the call ended: a path, rejected (the site refused a value), not_run, or waiting_for_confirmation at a confirmation. |
| `goal`      | When it applies | `met`, `not_met`, `unknown`                                                                                                                               | Whether the goal was met, once the run is over.                                                                          |
| `ms`        | Always          | A whole number                                                                                                                                            | How long it took, in milliseconds.                                                                                       |
| `errorKind` | When it applies | `not_found`, `not_operable`, `rejected`, `timeout`, `unexpected`, `invalid_arguments`, `not_started`, `busy`, `cancelled`, `not_registered`, `turned_off` | What stopped the call.                                                                                                   |
| `stepId`    | When it applies | A name                                                                                                                                                    | The id of the step.                                                                                                      |
| `toolName`  | Always          | A tool name                                                                                                                                               | Letters, digits and underscores, starting with a letter, at most 64.                                                     |
| `channel`   | Always          | `page`, `webmcp`, `bot`, `test`                                                                                                                           | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test.    |
| `traceId`   | When it applies | A name                                                                                                                                                    | The company's own id of the conversation or the job. Never a person's.                                                   |
| `workflow`  | When it applies | A name                                                                                                                                                    | What kind of work it is, such as support-chat.                                                                           |
| `tracePart` | When it applies | Text, at most 64 characters                                                                                                                               | Random: one load of a page, or one stephook.trace on a server. traceCall counts within it.                               |
| `traceCall` | When it applies | A whole number                                                                                                                                            | The place of the call in its part, from 1, in the order the calls began.                                                 |

## `tool_ran`

A tool that is no journey ran. Never what went in, what came out or what was thrown.

| Field       | Present         | Holds                           | What it says                                                                                                          |
| ----------- | --------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `kind`      | Always          | `wrapped`                       | What the tool is made of: wrapped is a function of the company's own.                                                 |
| `toolName`  | Always          | A name                          | Its name in the company's code.                                                                                       |
| `status`    | Always          | `completed`, `failed`           | Whether its function returned or threw.                                                                               |
| `ms`        | Always          | A whole number                  | How long it took, in milliseconds.                                                                                    |
| `channel`   | Always          | `page`, `webmcp`, `bot`, `test` | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `server`    | When it applies | `true`                          | It ran on the company's server. Taken only with the server key.                                                       |
| `traceId`   | When it applies | A name                          | The company's own id of the conversation or the job. Never a person's.                                                |
| `workflow`  | When it applies | A name                          | What kind of work it is, such as support-chat.                                                                        |
| `tracePart` | When it applies | Text, at most 64 characters     | Random: one load of a page, or one stephook.trace on a server. traceCall counts within it.                            |
| `traceCall` | When it applies | A whole number                  | The place of the call in its part, from 1, in the order the calls began.                                              |

## `tools_wrapped`

A page wraps the company's own tools that have no words in StepHook yet. Names only.

| Field   | Present | Holds           | What it says                       |
| ------- | ------- | --------------- | ---------------------------------- |
| `tools` | Always  | A list of names | Their names in the company's code. |

## `api_tool_ran`

A call of an API tool ended. Never what was sent or what came back.

| Field       | Present         | Holds                                                                                                                      | What it says                                                                                                          |
| ----------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `toolName`  | Always          | A tool name                                                                                                                | Letters, digits and underscores, starting with a letter, at most 64.                                                  |
| `status`    | Always          | `completed`, `failed`, `declined`, `abandoned`, `not_run`, `may_have_happened`                                             | How it ended. may_have_happened: it was sent, and no answer came.                                                     |
| `errorKind` | When it applies | `invalid_arguments`, `no_value`, `signed_out`, `user_changed`, `busy`, `cancelled`, `refused`, `unreachable`, `unexpected` | What stopped it.                                                                                                      |
| `ms`        | Always          | A whole number                                                                                                             | How long the service took, in milliseconds. 0 when nothing was sent.                                                  |
| `channel`   | Always          | `page`, `webmcp`, `bot`, `test`                                                                                            | What drove the run: page (nobody performed it), webmcp (an agent called its tool), bot (the site's own code) or test. |
| `traceId`   | When it applies | A name                                                                                                                     | The company's own id of the conversation or the job. Never a person's.                                                |
| `workflow`  | When it applies | A name                                                                                                                     | What kind of work it is, such as support-chat.                                                                        |
| `tracePart` | When it applies | Text, at most 64 characters                                                                                                | Random: one load of a page, or one stephook.trace on a server. traceCall counts within it.                            |
| `traceCall` | When it applies | A whole number                                                                                                             | The place of the call in its part, from 1, in the order the calls began.                                              |

## `trace_ran`

The work inside one stephook.trace on a server is over. Sent again when a call begins or answers later: the newest stands.

| Field       | Present         | Holds                       | What it says                                                                               |
| ----------- | --------------- | --------------------------- | ------------------------------------------------------------------------------------------ |
| `traceId`   | Always          | A name                      | The company's own id of the conversation or the job. Never a person's.                     |
| `workflow`  | Always          | A name                      | What kind of work it is, such as support-chat.                                             |
| `tracePart` | Always          | Text, at most 64 characters | Random: one load of a page, or one stephook.trace on a server. traceCall counts within it. |
| `server`    | Always          | `true`                      | Only a server sends it, with its server key.                                               |
| `status`    | Always          | `completed`, `failed`       | Whether its function returned or threw.                                                    |
| `ms`        | Always          | A whole number              | How long it took, in milliseconds.                                                         |
| `calls`     | Always          | A whole number              | How many calls of tools began.                                                             |
| `open`      | When it applies | A list of names             | The calls that have not answered, by their traceCall.                                      |

## `calls_allowed`

The calls to the company’s own service that a page lets tools make. Never a value.

| Field   | Present | Holds           | What it says |
| ------- | ------- | --------------- | ------------ |
| `calls` | Always  | A list of names |              |

## `connection`

A journey's tool was offered through an agent interface, or could not be.

| Field             | Present         | Holds                                                                                                                        | What it says                                                         |
| ----------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `journeyId`       | Always          | A name                                                                                                                       | The journey's id.                                                    |
| `toolName`        | Always          | A tool name                                                                                                                  | Letters, digits and underscores, starting with a letter, at most 64. |
| `protocol`        | Always          | Text, at most 32 characters                                                                                                  | The interface, such as webmcp.                                       |
| `protocolVersion` | When it applies | Text, at most 32 characters                                                                                                  | Its version, where it has one.                                       |
| `ok`              | Always          | `true` or `false`                                                                                                            | Whether the tool is offered.                                         |
| `binding`         | When it applies | `native`, `polyfill`, `other`                                                                                                | What answers: the browser itself, a polyfill, or something else.     |
| `reason`          | When it applies | `insecure_context`, `blocked_by_permissions_policy`, `polyfill_error`, `tool_rejected`, `invalid_schema`, `connection_error` | Why the tool could not be offered.                                   |
| `thrown`          | When it applies | Text, at most 64 characters                                                                                                  | The name of what was thrown. Never its message.                      |

## `settings_rejected`

A site bundle failed a check. The bundle in use stays.

| Field    | Present | Holds                                                                                                | What it says           |
| -------- | ------- | ---------------------------------------------------------------------------------------------------- | ---------------------- |
| `reason` | Always  | `bad_shape`, `missing_alg`, `unknown_key`, `bad_signature`, `unverifiable`, `wrong_site`, `rollback` | The check that failed. |

## `sdk_error`

Something went wrong inside the SDK. The page carries on.

| Field       | Present         | Holds                       | What it says                                    |
| ----------- | --------------- | --------------------------- | ----------------------------------------------- |
| `journeyId` | When it applies | A name                      | The journey's id.                               |
| `during`    | Always          | Text, at most 64 characters | What the SDK was doing, such as webmcp.attach.  |
| `thrown`    | Always          | Text, at most 64 characters | The name of what was thrown. Never its message. |

## Names that stay

Event types, field names and the values a field may hold are stored with every event. A released
one is never renamed or removed, so the JSON Schema also lists a few that the SDK no longer sends. The version goes up when a field's meaning changes or a field
goes. A new type or a new optional field needs no new version.
