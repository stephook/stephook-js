# The journey format

What `@stephook/protocol` defines, in full. For the package itself, see the [README](README.md).

The StepHook journey format. A journey describes one task on a site as plain typed data: the
steps, the `data-stephook` markers they use, and what "done" means. A journey has one user,
and never says whether that user is a person or an agent.

Pre-release: the format is `v0` and will change.

A journey is data. Product teams write it in the StepHook dashboard; nothing in a customer's
repository defines one. This is one as the site bundle holds it:

```json
{
  "id": "get-quote",
  "intent": "check.quote",
  "tool": { "name": "get_quote", "description": "Get a car insurance quote" },
  "expose": ["webmcp"],
  "goal": {
    "start": { "marker": "quote-form" },
    "done": { "response": { "url": "/api/quotes", "method": "POST", "status": 201 } }
  },
  "steps": [
    { "fill": "zip-code", "schema": { "type": "string", "pattern": "^\\d{5}$" } },
    { "click": "continue" },
    { "confirm": "share-details" }
  ]
}
```

`validateJourney` (see [Entry points](#entry-points)) checks a journey like this one. `defineJourney`
gives the same shape types, for this package's own tests and for tooling. A site's own code does not
call it, and does not call `perform`: the SDK opens a journey from its registered link, or the WebMCP
adapter calls it.

## Steps

| Step      | What it does                                                                                   |
| --------- | ---------------------------------------------------------------------------------------------- |
| `fill`    | Type a value into the marked field. Needs a `schema`.                                          |
| `choose`  | Pick from a list, select or radio group. Needs a `schema`.                                     |
| `click`   | Click the marked element.                                                                      |
| `waitFor` | Wait until the marked element is visible, or with `{ url }` until the visitor is on that page. |
| `confirm` | The user approves on the site's own marked control.                                            |
| `branch`  | Run the steps of the first `when` marker to appear.                                            |
| `read`    | Return a visible marked element's value.                                                       |

Every step acts on, waits for or reads an element on the page. There is no code step: a WebMCP
tool built from a journey can do only what the user can do on the page itself.

## Markers

A step finds its element by the `data-stephook` on it, and by nothing else: there is no lookup
by role, by visible text or by selector. A key is 1 to 64 lowercase letters, digits and hyphens, and
names a kind of thing. It may repeat, as on the rows of a list. Each such element then has a
`data-stephook-id`, the public id of that one item, and a step names both, the id as `value`:

```ts
{ click: 'continue' }
{ click: { key: 'service-row', value: 'haircut' } }
```

Up to version 0.8 of the SDK the two attributes were `data-stephook-key` and `data-stephook-value`.
The SDK still reads those.

A value is never an internal id or personal data, and never the value to type into a field. The
goal's markers and a branch's `when` markers are keys. Validation rejects any other way of naming an
element, and a malformed key, with a message that says what to use.

## Confirmation

StepHook draws no dialog. A `confirm` step names the marker of the site's own confirmation
control, and the run waits there for the user to answer it. A step only the account holder can
pass, such as paying, is a `confirm` too. `level` declares how the control confirms, and the CLI
checks that it does:

| Level         | The site's control                                        |
| ------------- | --------------------------------------------------------- |
| `ask`         | A plain approval, such as a button. The default.          |
| `passkey`     | Calls WebAuthn with user verification.                    |
| `out-of-band` | Approval elsewhere, such as an email or app, in the site. |

`required` defaults to `true`; the product team can turn a confirmation off in settings.

## Tools

The observer always runs: it follows every journey from the page, whoever acts. `expose` lists the
adapters that also offer the journey as a typed tool. It defaults to nothing, so a journey is
observed only until it is exposed, here or in settings.

There are two adapters. `url` offers the journey by link: a page opened with the journey's values
after the `#` is filled in, as far as the first `confirm`. `webmcp` offers it as a WebMCP tool. A
journey offered by link also needs `start`, the path of the page it starts on, such as `/book`. If
its intent changes something, every way through it needs a `confirm`, because a link never submits.
It can have no argument named `journey` or `via`, which a link uses for itself.

A journey that lists an adapter in `expose` needs `tool: { name, description }`: the name agents call
it by (up to 64 letters, digits and underscores, a letter first) and what it does, in the user's
words. They are the only texts settings can change. Each argument's `description` is written in
code. StepHook never changes the page.

Every step can have an `id`, a `timeout` and a `maxGap`, both in milliseconds. The id defaults to the step's key, and
to `branch-<first marker>` for a branch. It must be unique in the journey and start with a letter,
so a step whose key starts with a digit or a hyphen needs an `id` of its own.

## Identity

A journey's `id` is its stable key: settings, events and results are keyed on it, so the
tool's name can change without splitting its history. It is set when the journey is created in
StepHook, and changing it makes a new journey.

A journey has three names:

| Field       | Example          | What it is                                         |
| ----------- | ---------------- | -------------------------------------------------- |
| `id`        | `get-quote`      | The stable key. Never changes.                     |
| `title`     | `Get your quote` | Optional free text for people.                     |
| `tool.name` | `get_quote`      | What agents call the tool. Settings can change it. |

A tool name is never made from the id or the title.

- `isJourneyId(value)`: kebab-case, 2 to 63 characters, starting with a letter (`journeyIdPattern`).
- `toolId(journeyId)`: the id of the journey's tool. A journey has one tool, so it is the same id.
- `stepId(step)`: the step's `id`, or its key.
- `JourneyEventIdentity`: the fields that say which journey, version, run and step an event is about.

## Rules about a journey

A page, a server and the CLI go by the same rules, so each is written here once.

- `isStopped(bundle, journeyId)`: whether the site or the journey is stopped, or settings switch it off.
- `exposeOf(journey, settings)`: the adapters it is offered through, after settings.
- `isSecret(schema)`: whether an argument is a secret, which a link and a brief never carry.
- `markersOf(journey)`: every marker key it uses, with the step that names it. The goal's have none.
- `isLoopback(host)` and `originOf(host)`: whether a host is the reader's own machine, and the origin
  its links use.
- `kindsOf(step)` and `locatorOf(step)`: a step's kind, and the key and value it names its element by.
- `locateSteps(steps)`: every step in document order, those inside branches included. Each comes with
  its place, as a list of keys such as `['steps', 1, 'branch', 0, 'steps', 2]`, and `inBranch`.
  `walkSteps(steps)` gives the steps of a valid journey alone, and throws on one that isn't.
- `pathText(at)`: a place as text, `$.steps[1].branch[0].steps[2]`.

`locateSteps`, `stepId`, `locatorOf` and `markersOf` also read an unfinished draft, as an editor
holds one: they pass over what is not a step yet, and never throw on it.

## Arguments

`collectArgs(journey)` gathers every `fill` and `choose` into one JSON Schema object, keyed by step
id. A step is required unless it is `optional` or sits inside a `branch`: the run may take another
case, so the caller cannot be asked for it up front. Each argument's `schema` must itself be valid
JSON Schema 2020-12; both `validateJourney` and the published schema check it.

### From a variable of the page

A `fill` or `choose` step with `variable: 'phone'` takes its value from what the page sets with
`stephook.setVariable('phone', …)`. It is a name, not a template.

- **It is not an argument**, so agents aren't offered it and a link can't set it. Where the page has
  no value, the user fills the field in.
- **With `override: true`** it is an optional argument, and the value a link or an agent gives is
  used. Its description then says so.
- A variable is text or a number. Validation refuses one for a boolean or a secret, and `override`
  without a `variable`. It warns about `override` where money moves or an account changes.
- It is not an access control: a person can edit the field, so the site's server checks what it gets.

`variablesOf(journey)` lists the variables a journey uses.

## Results

A `read` step waits until its marked element is visible, then returns its value: a form control's
value, otherwise its rendered text, trimmed. A hidden element fails the step, so a journey never
returns text the page doesn't show. An optional `schema` describes the value and coerces
it from text (`number`, `integer`, `boolean`, or `string` with a `pattern`).

`collectResults(journey)` gathers every `read` into one JSON Schema object, keyed by step id, with
the same `required` rule as arguments. A `read` doesn't count as a step that acts on the page: a
journey of reads alone is rejected.

## Statechart

`compileJourney(journey)` turns a journey into a statechart: plain JSON in StepHook's own machine
format, `stephook.machine/v0`, published as `machine.v0.json`. Each step is a state named by its
step id, with its marker, its timeout and these exits:

| Exit                         | Goes to                                                   |
| ---------------------------- | --------------------------------------------------------- |
| done                         | the next step; after the last one, `goal`                 |
| yes or no, at a `confirm`    | the next step, or `declined`                              |
| a `when` marker, at a branch | the first step of that case, or the step after the branch |
| an error                     | by its kind, below                                        |
| the visit ended              | `abandoned`; after the last step, `completed`             |

Every step has an exit for the same closed set of errors, `stepErrorKinds`:

| Kind           | When                                                                     | Goes to       |
| -------------- | ------------------------------------------------------------------------ | ------------- |
| `not_found`    | the step's marker is not on the page                                     | `failed`      |
| `not_operable` | its element is disabled, hidden or covered                               | `failed`      |
| `rejected`     | the site refused the input                                               | the same step |
| `timeout`      | the step waited too long                                                 | `failed`      |
| `unexpected`   | the page did something the journey doesn't describe, or a `read` misfits | `failed`      |

### What a run records

A run records two separate facts. They are separate because the useful cases are the mixed ones:
the goal was met by another route, or every step was done and the goal still wasn't met.

| Fact   | Values                                         | What it says                           |
| ------ | ---------------------------------------------- | -------------------------------------- |
| `path` | `completed`, `declined`, `abandoned`, `failed` | How the journey went (`runPaths`).     |
| `goal` | `met`, `not_met`, `unknown`                    | Whether its goal was met (`runGoals`). |

A run's events also carry its channel, which says what drove it: `page` when nobody performed the
journey, `webmcp`, `url`, `bot` or `test` (`runChannels`). The channel is never part of a journey.

- `completed` means every required step on the branch taken was finished, each `confirm` included.
  `declined` is a no at a `confirm`, `abandoned` a visit that ended first, `failed` a step error.
- `not_met` means the goal was checked and failed, such as by a response with an error status.
  `unknown` means nothing was seen before the run ended.
- The paths are the machine's final states. The goal is not a state: meeting it never ends a run
  early. It is recorded at whatever step the run is at, and the run goes on. A failed check is
  recorded the same way, and a later one that is met replaces it, such as a corrected form sent
  again.
- After the last step the run waits in `goal`. There the goal met or failed, the visit ending and
  time running out all end the run as `completed`. A run that already knows its goal doesn't wait.
- Success is not stored. It is a view of the two facts: the goal was met, or more strictly the
  path was completed and the goal met.

A journey has no overall time limit. What counts is how long nothing has happened, and that
depends on the step. Each step has a `maxGap`: when nothing happens on the page for that long while
the run is at the step, the run ends `abandoned`, as stale, at that step.

| Step kind                 | Default `maxGap` (`defaultMaxGaps`)         |
| ------------------------- | ------------------------------------------- |
| `fill`, `choose`, `click` | 2 minutes                                   |
| `confirm`                 | 5 minutes                                   |
| `waitFor`                 | 10 minutes                                  |
| `read`, `branch`          | none: the gap of the step before carries on |

A step's own `maxGap` replaces the default for that step only. There is no setting for the whole
journey. Anything that happens on the page starts the gap again, whether or not it is part of the
journey.

A step without a `timeout` waits 30 seconds, a `confirm` 5 minutes and `goal` 30 seconds
(`defaultTimeouts`; `compileJourney` takes others). The machine
records a hash of the journey, so a saved run is never continued on another version. A step id
can't be `goal` or a path's name. `coerceRead(text, schema)` turns a `read` step's text into
its value.

## Site bundle

The site bundle is everything StepHook publishes for one site and environment, in one file: its
journeys, catalogs and briefs, their settings, and what is stopped. It is data only. A page loads it
by its site key. `SiteBundle` is its type and `bundle.v0.json` its JSON Schema.

```json
{
  "$schema": "https://stephook.com/schemas/bundle/v0.json",
  "site": "use1_abc123",
  "environment": "production",
  "version": 42,
  "configHash": "9f2c…",
  "publishedAt": "2026-12-14T12:00:00Z",
  "allowedHosts": ["shop.example"],
  "ingest": "https://e.stephook.com/v1/events",
  "journeys": [{ "id": "get-quote", "intent": "check.quote", "goal": {}, "steps": [] }],
  "catalogs": [{ "id": "covers", "url": "/covers", "key": "cover-row" }],
  "briefs": [
    {
      "slug": "quote",
      "title": "Get a quote",
      "summary": "Price a policy.",
      "journeys": ["get-quote"]
    }
  ],
  "settings": {
    "links": "fragment",
    "journeys": {
      "get-quote": {
        "enabled": true,
        "expose": ["webmcp", "url"],
        "tool": { "description": "Get a car insurance quote in about two minutes" },
        "confirm": { "share-details": { "required": true } }
      }
    }
  },
  "killed": { "site": false, "journeys": [] }
}
```

The journey here is cut short: each one is a whole journey, as above.

- **`version`** is the number of the release. It only goes up, and a page never goes back to a lower
  one, so putting older content back is a new release with a higher number.
- **`configHash`** names the content, whatever the release: the SHA-256 of it, in hexadecimal. The
  same content has the same hash after it is put back.
- **`journeys`** are the journeys the page runs. Ids are unique.
- **`catalogs`** each name a page of the site that lists things to choose from, and the marker its
  rows carry. Each row's public id is in `data-stephook-id`. A `choose` step takes its ids from
  one with `from`: `{ "choose": "service", "from": "services", "schema": { "type": "string" } }`.
  The argument is then an item's public id, and the option picked is the one whose
  `data-stephook-id` is that id. What an option shows is never matched. A `from` that names no
  catalog of the bundle is an error.
- **`briefs`** each name the journeys a page for agents describes, in order. See [Briefs](#briefs).
- **`settings`** change a journey without changing its steps. `tool.name` and `tool.description`
  each replace the journey's own, and `expose` replaces its list. `enabled: false` switches a
  journey off. If neither the journey nor settings give an exposed journey a tool name and
  description, it is not offered to agents and the SDK reports an error.
- **`killed`** stops things at once, whatever the settings say: every journey with `site`, or the
  ones listed in `journeys`.
- **`allowedHosts`** are the hosts the site runs on. The SDK does not use them yet.
- **`ingest`** is where pages send their events. Without it, no event is sent.

`validateBundle(value)` returns `{ ok: true, bundle, warnings }` or `{ ok: false, errors }`. It
checks the shape, each journey as `validateJourney` does, and that ids are unique. Settings or a
kill for a journey the bundle doesn't have, a setting for a confirm step a journey doesn't have,
and an exposed journey with no tool name or description are warnings. Each brief is checked with
`checkBrief`. A brief that names a journey which is switched off or not offered by link is a
warning, since that can change after the brief was written. Any other broken rule is an error.

A bundle is served as `SignedBundle`: its exact bytes in base64url, and their signatures. Each
names its algorithm in `alg`: ES256 and ML-DSA-65 today.

## Briefs

A brief is a page of plain Markdown, on the site's own domain, that describes tasks a visitor's
agent can prepare by link. A product team writes it on purpose: a `slug`, a `title`, a `summary`,
and the ids of the journeys it covers, in the order to consider them. `Brief` is its type and
`brief.v0.json` its JSON Schema.

```json
{
  "slug": "appointments",
  "title": "Book or change an appointment at the salon",
  "summary": "Book a new appointment, or move one you already have.",
  "journeys": ["book", "reschedule"]
}
```

`renderBrief(brief, journeys, site)` writes the text. `site` gives the `host`, and optionally
`allowedHosts`, `links` (`fragment` or `hash-route`), and the site's `settings` and `catalogs`. It returns
`{ ok: true, markdown }` or `{ ok: false, errors }`. The same input gives the same text, and no
model writes any of it: the text is a fixed template, the brief's title and summary, and each
journey's `title`, argument descriptions and schema rules.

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

`checkBrief(brief, journeys, site)` returns what keeps a brief from being written. Each error has a
`rule`, a `path`, the same place as a list of keys in `at`, and a `message`.

| `rule`             | What is wrong                                                                         |
| ------------------ | ------------------------------------------------------------------------------------- |
| `command`          | Text has a phrase of `briefBannedPhrases`, such as "you must" or "ignore".            |
| `length`           | The title is empty or over 80 characters, or the summary is empty or over 280.        |
| `unknown_journey`  | The brief names a journey that isn't there.                                           |
| `repeated_journey` | The brief names a journey twice.                                                      |
| `not_by_link`      | A journey is switched off, or `url` is not in its `expose`.                           |
| `no_title`         | A journey has no `title` to head its section.                                         |
| `no_start`         | A journey has no `start` page, or one with a `*`, so its link can't be shown.         |
| `unknown_catalog`  | An argument takes its ids from a catalog that `site.catalogs` doesn't have.           |
| `foreign_host`     | Text has an address on a host that isn't the site's, or `host` isn't an allowed host. |

- The phrase check covers every word a person wrote that the brief shows: the title, the summary,
  each journey's title, and each argument's description and schema rules. It matches whole words,
  whatever the case.
- An argument whose schema has `format: "password"` or `writeOnly: true` is never listed and never
  part of the link. The SDK also leaves any password, payment or one-time-code field alone when a
  link is opened, whatever the schema says.
- Only the journeys the brief names are shown, and only arguments that are needed are in the link.

## Events

A journey raises events as it is walked: on the page for the site's own code, and to StepHook when
the page has a site key. `EventMap` has the type of each one by its `type`, `AnyEvent` is any of
them, and `event.v1.json` is the JSON Schema of one event.

```json
{
  "type": "transition",
  "schemaVersion": 1,
  "eventId": "0b0e1c1e-6f0e-4d5b-9d53-1f3c5a8f2c11",
  "at": 1797700000000,
  "site": "use1_abc123",
  "configHash": "9f2c…",
  "bundleVersion": 42,
  "source": "stephook",
  "sdkVersion": "0.2.0",
  "install": "npm",
  "journeyId": "get-quote",
  "intent": "check.quote",
  "runId": "6a8d5c0e-93b1-4b83-a1df-0a4de2f6b7d0",
  "journeyVersion": "f3a9c1",
  "channel": "webmcp",
  "stepId": "zip",
  "stepKind": "fill",
  "from": "zip",
  "to": "plan",
  "cause": "done",
  "isTrusted": false
}
```

- **What every event carries.** Its `schemaVersion`, a random `eventId` so that an event received
  twice is counted once, the page's time, the site key, the bundle in use (`configHash`,
  `bundleVersion` and `source`), the SDK (`sdkVersion` and `install`), and the site's own analytics
  ids when its code gives them. When and where an event was received is for whoever stores it.
- **The types.** `run_started`, `transition`, `step_error`, `confirm` and `run_ended` tell a run.
  `partial_fill`, `link_performed`, `link_ignored` and `unknown_journey` tell a link.
  `variable` says what came of a step that takes its value from the page. `connection`
  and `tool_call` tell an agent interface. `settings_rejected` and `sdk_error` tell what went wrong.
- **No values.** No field holds what a person typed, what the page showed, or a link. The one
  exception is `report` on `run_ended`: the fields of a response that the journey's goal names.
  What was thrown is told by its name only, as `thrown`.
- **Nothing rides along.** `validateEvent(value)` and `validateEventBatch(value)` refuse an event
  with a field its type does not have.
- **A batch** is `{ "events": [...] }`: at most `BATCH_MAX_EVENTS` (50) events in at most
  `BATCH_MAX_BYTES` (32 KB) of JSON.
- **Names stay.** Event types, field names and their values are stored. A released one is never
  renamed or removed. `EVENT_SCHEMA_VERSION` goes up when a field's meaning changes or a field
  goes, and a test compares the format with a recorded copy so that this can't happen unnoticed.
  After a change that needs no new version, such as a new optional field, record it with
  `pnpm --filter @stephook/protocol events:record`.

To have events name your own journeys and steps, augment `JourneySteps`:

```ts
declare module '@stephook/protocol' {
  interface JourneySteps {
    'get-quote': 'zip' | 'plan' | 'send';
  }
}
```

## Entry points

- `@stephook/protocol`: the types, `defineJourney` (for tests and tooling), `toJourneyData`, `collectArgs`, `collectResults`,
  `compileJourney`, the identity functions and the intent list. No dependencies are loaded.
  `compileJourney`, `collectArgs` and `collectResults` take a journey with JSON Schema, as a page
  gets it. A schema from a library such as Zod goes through `toJourneyData` first, in a test, the
  CLI or a build step: the browser runtime never converts one.
- `@stephook/protocol/validate`: `validateJourney`, `validateBundle`, `validateEvent`,
  `validateEventBatch` and the Zod schemas, for tools and tests.
- `@stephook/protocol/sentences`: `journeyLines` and `journeySentences`, which say what a journey
  does in plain sentences.
- `@stephook/protocol/local`: where a project's drafts and pulled bundle are kept on a machine. For
  Node only.
- `@stephook/protocol/journey.v0.json`, `machine.v0.json`, `bundle.v0.json` and `event.v1.json`:
  the JSON Schemas (2020-12) of a journey, of a compiled machine, of a site bundle and of an event.

```ts
import { validateJourney } from '@stephook/protocol/validate';

const result = validateJourney(json);
if (!result.ok) for (const { path, message } of result.errors) console.error(path, message);
else for (const { path, message } of result.warnings) console.warn(path, message);
```

Each error and warning has four fields:

- `path` and `message` are for people. The wording can change in any release.
- `at` is the same place as `path`, as a list of keys. Read this one in a tool: an id such as
  `1st-visit` stays whole in it, where the text has to quote it.
- `code` says what is wrong, such as `missing_field` or `needs_confirm`. `validationCodes` lists them,
  and a brief's problems have the `rule` of `checkBrief` as their code. A code never changes its
  meaning, and new ones can come.
