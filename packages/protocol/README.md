# @stephook/protocol

The StepHook journey format. A journey describes one task on a site as plain typed data: the
steps, the `data-agent` markers they use, and what "done" means.

Pre-release: the format is `v0` and will change.

```ts
import { defineJourney } from '@stephook/protocol';

export default defineJourney({
  id: 'get-quote',
  intent: 'check.quote',
  description: 'Get a car insurance quote',
  goal: {
    start: { marker: 'quote-form' },
    done: { response: { url: '/api/quotes', method: 'POST', status: 201 } },
  },
  steps: [
    { fill: 'zip-code', schema: { type: 'string', pattern: '^\\d{5}$' } },
    { click: 'continue' },
    { confirm: 'share-details', text: 'The person approves sharing their details.' },
  ],
});
```

## Steps

| Step       | What it does                                                |
| ---------- | ----------------------------------------------------------- |
| `fill`     | Type a value into the marked field. Needs a `schema`.       |
| `choose`   | Pick from a list, select or radio group. Needs a `schema`.  |
| `click`    | Click the marked element.                                   |
| `waitFor`  | Wait until the marked element is visible.                   |
| `confirm`  | The person approves on the site's own marked control.       |
| `takeOver` | Hand control to the person, as the last step. Needs `text`. |
| `branch`   | Run the steps of the first `when` marker to appear.         |
| `read`     | Return a visible marked element's value to the agent.       |

Every step acts on, waits for or reads an element a person can see and use. There is no code
step: a WebMCP tool built from a journey can do only what a person can do on the page.

## Confirmation

StepHook draws no dialog. A `confirm` step names the marker of the site's own confirmation
control, and a driver's tool stops there for the person to answer. `text` tells the agent what it
is waiting for. `level` declares how the control confirms, and the CLI checks that it does:

| Level         | The site's control                                        |
| ------------- | --------------------------------------------------------- |
| `ask`         | A plain approval, such as a button. The default.          |
| `passkey`     | Calls WebAuthn with user verification.                    |
| `out-of-band` | Approval elsewhere, such as an email or app, in the site. |

`required` defaults to `true`; the product team can turn a confirmation off in settings.

## Agents

The observer always runs: it follows every journey from the page, whoever acts. `expose` lists the
drivers that also offer the journey to agents as a typed tool. It defaults to `['webmcp']`, and
`[]` means the journey is observed only. The product team can change it in settings.

## Keyed text

A journey's `description` and `title`, each argument's `title` and `description`, each result's
`description`, and the `text` of `confirm` and `takeOver` are keyed text: plain strings that settings and
experiments can change without a release. `listKeys(journey)` lists them. They reach agents only,
through a driver: StepHook never changes the page.

Every step can have an `id` and a `timeout` in milliseconds. The id defaults to the marker or key,
and to `branch-<first marker>` for a branch. It must be unique in the journey.

## Arguments

`collectArgs(journey)` gathers every `fill` and `choose` into one JSON Schema object, keyed by step
id. A step is required unless it is `optional` or sits inside a `branch`: the run may take another
case, so the agent cannot be asked for it up front. Each argument's `schema` must itself be valid
JSON Schema 2020-12; both `validateJourney` and the published schema check it.

## Results

A `read` step waits until its marked element is visible, then returns its value: a form control's
value, otherwise its rendered text, trimmed. An element a person can't see fails the step, so a
journey never returns agent-only hidden text. An optional `schema` describes the value and coerces
it from text (`number`, `integer`, `boolean`, or `string` with a `pattern`).

`collectResults(journey)` gathers every `read` into one JSON Schema object, keyed by step id, with
the same `required` rule as arguments. A `read` doesn't count as a step an agent performs: a
journey of reads alone is rejected.

## Statechart

`compileJourney(journey)` turns a journey into a statechart: plain JSON in StepHook's own machine
format, `stephook.machine/v0`, published as `machine.v0.json`. Each step is a state named by its
step id, with its marker, its text keys, its timeout and these exits:

| Exit                         | Goes to                                                   |
| ---------------------------- | --------------------------------------------------------- |
| done                         | the next step; after the last one, `goal`                 |
| yes or no, at a `confirm`    | the next step, or `person_declined`                       |
| a `when` marker, at a branch | the first step of that case, or the step after the branch |
| done, at a `takeOver`        | `goal_after_handover`                                     |
| an error                     | by its kind, below                                        |
| the goal met, at any step    | `succeeded`                                               |
| the goal failed, at any step | `wrong_outcome`                                           |
| the visit ended              | `abandoned`, or `handed_over` after a `takeOver`          |

Every step has an exit for the same closed set of errors, `stepErrorKinds`:

| Kind           | When                                                                     | Goes to       |
| -------------- | ------------------------------------------------------------------------ | ------------- |
| `not_found`    | the step's marker is not on the page                                     | `failed`      |
| `not_operable` | its element is disabled, hidden or covered                               | `failed`      |
| `rejected`     | the site refused the input                                               | the same step |
| `timeout`      | the step waited too long                                                 | `failed`      |
| `unexpected`   | the page did something the journey doesn't describe, or a `read` misfits | `failed`      |

A `takeOver` doesn't end the run. The person has control, and the run waits in
`goal_after_handover`: it succeeds if they reach the goal, and ends as `handed_over` if they don't.
In `goal`, time running out ends the run as `wrong_outcome`.

A step without a `timeout` waits 30 seconds, a `confirm` 5 minutes, `goal` 30 seconds and
`goal_after_handover` 30 minutes (`defaultTimeouts`; `compileJourney` takes others). The machine
records a hash of the journey, so a saved run is never continued on another version. A step id
can't be `goal` or an outcome's name. `coerceRead(text, schema)` turns a `read` step's text into
its value.

## Settings

A settings file changes what agents see without a release: which journeys run, their texts and
whether a step needs confirmation. It is data only, for one site and environment, and the format is
open, so a site can host its own. `Settings` is its type and `settings.v0.json` its JSON Schema.

```json
{
  "$schema": "https://stephook.com/schemas/settings/v0.json",
  "site": "sk_live_abc123",
  "environment": "production",
  "version": 42,
  "publishedAt": "2026-12-14T12:00:00Z",
  "paused": false,
  "journeys": {
    "get-quote": {
      "enabled": true,
      "toolName": "get_quote",
      "text": { "get-quote.description": "Get a car insurance quote in about two minutes" },
      "confirm": { "share-details": { "required": true } }
    }
  }
}
```

Texts use the keys `listKeys` gives, and each replaces the text in code. `paused` stops every
journey, `enabled: false` stops one, and `version` only goes up.

`validateSettings(value, { journeys })` returns `{ ok, errors, warnings }`. A text over its limit is
an error: 64 characters for a title, 280 for the text of a `confirm` or `takeOver`, 1,024 for a
description. A title is free text. `toolName` is the name agents call the tool by: up to 64 letters,
numbers and underscores, starting with a letter. An id or key the given journeys don't have is a warning, because their
code may not be deployed yet.

A hosted file is served as `SignedSettings`: the file's exact bytes in base64url, and its
signatures. Each names its algorithm in `alg`: ES256 and ML-DSA-65 today.

## Entry points

- `@stephook/protocol`: the types, `defineJourney`, `toJourneyData`, `collectArgs`, `collectResults`,
  `listKeys`, `compileJourney` and the intent list. No dependencies are loaded.
- `@stephook/protocol/validate`: `validateJourney`, `validateSettings` and the Zod schemas, for tools
  and tests.
- `@stephook/protocol/journey.v0.json`, `machine.v0.json` and `settings.v0.json`: the JSON Schemas
  (2020-12) of a journey, of a compiled machine and of a settings file.

```ts
import { validateJourney } from '@stephook/protocol/validate';

const result = validateJourney(json);
if (!result.ok) for (const { path, message } of result.errors) console.error(path, message);
```
