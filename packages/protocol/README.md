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
    { confirm: 'share-details', text: 'Share your details?' },
  ],
});
```

## Steps

| Step       | What it does                                               |
| ---------- | ---------------------------------------------------------- |
| `fill`     | Type a value into the marked field. Needs a `schema`.      |
| `choose`   | Pick from a list, select or radio group. Needs a `schema`. |
| `click`    | Click the marked element.                                  |
| `waitFor`  | Wait until the marked element is visible.                  |
| `confirm`  | Ask the person to approve. Needs `text`.                   |
| `takeOver` | Hand control to the person. Ends the run. Needs `text`.    |
| `branch`   | Run the steps of the first `when` marker to appear.        |
| `read`     | Return a visible marked element's value to the agent.      |

Every step acts on the page's own markup. There is no code step: a WebMCP tool built from a
journey can do only what a person can do on the page.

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

## Entry points

- `@stephook/protocol`: the types, `defineJourney`, `toJourneyData`, `collectArgs`, `collectResults`,
  `listKeys` and the intent list. No dependencies are loaded.
- `@stephook/protocol/validate`: `validateJourney` and the Zod schemas, for tools and tests.
- `@stephook/protocol/journey.v0.json`: the JSON Schema (2020-12).

```ts
import { validateJourney } from '@stephook/protocol/validate';

const result = validateJourney(json);
if (!result.ok) for (const { path, message } of result.errors) console.error(path, message);
```
