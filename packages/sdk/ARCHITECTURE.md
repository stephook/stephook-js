# Inside @stephook/sdk

How the SDK works and why, for people who work on it or want the detail. To add it to a site, start
with the [README](README.md).

The SDK is the browser runtime that follows journeys on the page, whoever acts, and
helpers for your server. Pre-release: names may change before 1.0.

```sh
npm i @stephook/sdk
```

| Import                  | Holds                                                    | Runs in            |
| ----------------------- | -------------------------------------------------------- | ------------------ |
| `@stephook/sdk/browser` | The runtime: observer, statechart, adapters, site bundle | The page           |
| `@stephook/sdk/server`  | Server helpers: `brief()` serves your briefs             | Server routes only |
| `@stephook/sdk`         | Shared types only, no code                               | Anywhere           |

Each entry point is its own set of files, so a page bundle never holds server code. The server
entry throws if it is loaded in a page.

## How you use it

You do two things in your code. Product teams do the rest in StepHook.

1. **Mark your elements** with `data-stephook`, and a `data-stephook-id` where a key repeats.
   `npx stephook register` reports the keys it finds, so your product team can build on them.
2. **Start the SDK** with your site's key.

```html
<button data-stephook="book-submit">Book</button>
```

```ts
import { stephook } from '@stephook/sdk/browser';

stephook.init({ siteKey: 'us1_abc123' });
```

Your product team builds each journey from your markers in the StepHook dashboard and publishes it.
No journey is written in your repository: there is no `defineJourney` to import and no
`stephook push`. Before there is a site, a developer or a coding agent can try drafts on their own page:
the CLI keeps them in the home folder, and `stephook link` uploads them once. A journey is reached by your own chatbot through
[`stephook.tools()`](#tools-for-the-pages-own-code), by its registered page with the arguments after the
`#` (a [link](#links)), or, where you allow it, by an agent through WebMCP. The SDK does the rest.

In MCP terms, a journey is a tool, a catalog is a resource, and a brief works like a prompt that
agents read by address.

The observer follows each journey, whoever acts. The WebMCP adapter offers it to agents as a tool when the journey allows it.

- **`init(options)`** starts the SDK. Only the first call counts. Options: `siteKey` (the SDK loads
  the site's journeys and settings from StepHook with it), `journeys` (journey data for local
  development and tests; the product team builds production journeys in StepHook), `bundleUrl`
  (a bundle served on your own machine in development) and `debug`.
- **`register(journey)`** adds a journey, before or after `init`, and returns a function that
  removes it. Ids are unique: the first journey with an id stays.
- **`journey(id).perform(args, options)`** does a journey's steps on the page. It is what the WebMCP
  adapter calls, and what a test can call. See [Performing a journey](#performing-a-journey).
- **`tools()`** lists the page's tools for your own chatbot, each with a `call`. See
  [Tools for the page's own code](#tools-for-the-pages-own-code).
- **`on(type, handler)`** subscribes to one type of event, or to all of them with `event`, and
  returns a function that unsubscribes. Subscribe before `init` to hear what goes wrong in it.
- **Events** so far: `run_started`, `step` and `run_ended` (below), `sdk_error` when something goes wrong inside the SDK, and `settings_rejected`,
  with a `reason`, when a site bundle fails a check.
- **`debug`** checks each journey before it runs, skips one that is not valid, and logs errors and warnings.

On a server, `init` does nothing.

## Serving briefs

A brief is served on your own domain, at a path you choose. `brief(request, options)` from
`@stephook/sdk/server` does it from one route. It uses only `fetch`, `Request`, `Response` and
`Headers`, so the same function runs in every framework that has them.

```ts
// Next.js App Router: app/steps/[slug]/route.ts
import { brief } from '@stephook/sdk/server';
export const GET = (request: Request) => brief(request, { siteKey: 'us1_abc123' });

// Astro: src/pages/steps/[slug].ts, and SvelteKit: src/routes/steps/[slug]/+server.ts
export const GET = ({ request }) => brief(request, { siteKey: 'us1_abc123' });

// Remix or React Router: app/routes/steps.$slug.ts
export const loader = ({ request }) => brief(request, { siteKey: 'us1_abc123' });

// Hono
app.get('/steps/:slug', (c) => brief(c.req.raw, { siteKey: 'us1_abc123' }));
```

Node's built-in `http` server has no `Request` and `Response`, so make one and write the other out:

```ts
createServer(async (incoming, outgoing) => {
  const request = new Request(`https://${incoming.headers.host}${incoming.url}`, {
    method: incoming.method,
    headers: incoming.headers as Record<string, string>,
  });
  const response = await brief(request, { siteKey: 'us1_abc123', prefix: '/steps' });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(await response.text());
}).listen(3000);
```

- **The slug** is the last part of the path. With `prefix: '/steps'`, only `/steps/<slug>` is a
  brief. Without a prefix, any path of two parts is, and the second is the slug.
- **The text** is written from your site's signed bundle,
  `https://cdn.stephook.com/v1/<siteKey>/bundle.json`. Its signatures are checked as a page checks
  them, so nobody between StepHook and your server can change what agents read on your domain. The
  bundle is kept in memory for `ttlSeconds` (60 by default). After that StepHook is asked again
  with `If-None-Match`. `endpoint` names another place to fetch from, for tests and local
  development; only an address on your own machine may serve a brief nobody signed.
- **If StepHook can't be reached**, answers with an error or serves a bundle that fails a check,
  the last good bundle is used until the time it was signed for is over. With no bundle to use,
  the answer is `502`.
- **Answers:** `200` as `text/plain; charset=utf-8` with `Cache-Control`, the `ETag` and
  `X-Content-Type-Options: nosniff`; `304` when the reader's `If-None-Match` matches; `404` for a
  path that is no brief, or a brief that is unknown or switched off; `405` for a method other than
  `GET` and `HEAD`. It never throws.
- One bundle is kept for each site key, so made-up addresses can't fill the memory.

## Privacy

Without a site key, the SDK makes no network request, to StepHook or anyone else. Events go only
to your `stephook.on` handlers on the page. With a site key, it fetches that site's bundle from
StepHook: data only, never code. It then also sends its events to the address that bundle names,
in batches of at most 50 events and 32 KB, when a run ends, when a batch fills, at most five seconds after an event and when the page is left. A test checks this in Chromium, Firefox and
WebKit, and fails on any request the SDK makes.

## Script tag

Sites without a build step load the same runtime from jsDelivr, which serves the npm package's
files. Pin a version and keep the SRI hash: StepHook hosts no code. The tag reads its site key from
`data-site-key`, starts at once, and puts the SDK on `window.stephook`.

```html
<script
  src="https://cdn.jsdelivr.net/npm/@stephook/sdk@VERSION/dist/browser.global.js"
  integrity="sha384-HASH"
  crossorigin="anonymous"
  data-site-key="us1_abc123"
></script>
```

`browser.global.js` is one self-contained file, so its hash covers everything it runs. It leaves
out the WebMCP polyfill and the `debug` checks: a site that offers WebMCP adds the official
polyfill's own tag (`@w3c/webmcp-polyfill/dist/polyfill.js`) before this one, and `debug` needs the
npm package.

## How it fits together

`src/seams.ts` has the interfaces. All of it is internal.

- **The observer** is attached to every journey. It starts runs with `startRun()` and is the only
  one that sends them events.
- **An adapter** is attached to the journeys whose `expose`, from settings or else the journey, lists
  it, and loads as its own chunk the first time one does. An exposed journey with no tool name or
  description in either place gets no adapter, and the shell reports an `sdk_error`. It passes each call to the code that performs, which gets a read-only view of the run and acts on the page, where the observer
  sees it.
- **The resolver** is the only way to read a lever. The tool's name and description come from the
  visit's variant, then settings, then the journey's `tool`. Whether a confirmation is required comes from settings, then the
  journey.
- **Tool names** come from settings, then the journey's id with `_` for `-`. When two running
  journeys have the same name, the one registered first keeps its tool. The other is reported as an
  `sdk_error` and is observed without a tool until the names differ.
- **The bundle** can stop the site (`killed.site`) or a journey (`killed.journeys`, or
  `enabled: false` in its settings). A stopped journey is
  detached from its adapters, then the observer, and its run stops. It is attached again when
  settings allow it.
- **Never breaks the page.** Each call into a part or a handler is caught and reported as an
  `sdk_error` event, once per error, and once per handler that throws. The event's `error` is
  whatever was thrown: check it before you send it anywhere.

## Markers

A step finds its element by `data-stephook`, and by `data-stephook-id` where a key repeats
and the step gives `{ key, value }`. There is no other lookup and no fallback. Before a step is
performed, and while a run waits at it, the element's kind is checked:

| Step               | The element with the key                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `fill`             | an `input` that takes a value, a `textarea`, a `select` or an element with `contenteditable`                        |
| `choose`           | a `select`, a group holding radio buttons, checkboxes or options, or radio buttons or checkboxes that share the key |
| `click`, `confirm` | a `button`, `a[href]`, a submit, button, checkbox or radio `input`, a `summary`, or an element with such a role     |
| `read`, `waitFor`  | any element                                                                                                         |

A `confirm` may also name a dialog that holds a `<key>-approve` button. An element of the wrong
kind, a key that is missing, and two separate visible elements where the step needs one all fail the
step (`not_operable` or `not_found`) and emit `step_error`. Another element is never used instead.

## The observer

`src/observer` turns what happens on elements marked with `data-stephook` into step events, the
same for a person, a browsing agent or an adapter. It only listens: it never writes to the page. It is its own
chunk, loaded with the first journey, and an adapter is attached only once it is listening.

- **A run starts** with the first input on the goal's start marker or the first step. A journey
  whose first step needs nobody to act, such as a `waitFor`, starts when the start marker appears.
- **A `fill` or `choose`** is done when its field has an answer: on `change`, or when a field that was
  typed in is left. Fields may be filled in any order. One left as the page preset it counts once a
  later step is done, and so does an optional one that is left out.
- **A `click`** is done once the page moves on from it: the element goes, the address changes or the
  next step can be used. **`waitFor`, `read` and `branch`** are done when their marker is visible. A
  `read` takes the value only while an agent's call waits for it.
- **A `confirm`** is the person's answer on the site's own control: a click on a marked button or a tick
  in a marked checkbox. In a marked dialog, mark its buttons too, as `<marker>-approve` and
  `<marker>-decline`. A `cancel` event, such as Escape in a `<dialog>`, declines. An action an adapter
  makes is never an answer, and neither is a click outside the marked element or on one of two.
- **The goal** is a marker that appears, or a response to one of the page's own requests. `fetch` and
  `XMLHttpRequest` are wrapped only while a journey with a response goal is attached, and the body
  stays on the page. What the goal says is recorded as soon as it is seen, at whatever step the run
  is at, and the run goes on to its last step. A response that fails the goal is recorded as
  `not_met`; a later one that meets it, such as a corrected form sent again, makes it `met`.
- **An optional `read`** whose element never shows is skipped: once the page has moved on to the
  next step or the goal is known, or when the step's time is up.

It reports these step errors:

| Error          | When                                                                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rejected`     | A field has `aria-invalid` and a visible message linked by `aria-errormessage` or `aria-describedby`. The run stays at the field, or at the click that sent the form. |
| `not_found`    | The marker never showed, for 10 seconds.                                                                                                                              |
| `not_operable` | The element was disabled, hidden or covered, for 10 seconds.                                                                                                          |
| `unexpected`   | The element was there, then went, and so did the rest of the journey's markers.                                                                                       |
| `timeout`      | What a `waitFor` or `branch` waits for never showed.                                                                                                                  |

A shorter step `timeout` shortens the 10 seconds. The timeout of a `fill`, `choose` or `click` counts
only while the page isn't ready for it, so a person can take their time. The same now goes for a
`confirm`.

What ends a run that nobody comes back to is the step's `maxGap`: 2 minutes at a `fill`, `choose`
or `click`, 5 at a `confirm`, 10 at a `waitFor`, or the step's own. Any input on the page, on a
marked element or not, starts the gap again. When it runs out the run ends `abandoned`, and
`run_ended` has `reason: 'stale'` and the step. A stale run is over: only the journey's first step
starts another.

| Event         | Fields                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `run_started` | `runId`, `journeyVersion`, `channel`                                                                                                                               |
| `transition`  | those, `stepId`, `stepKind`, `from`, `to`, `cause` (`done`, `skipped`, `approved` or `declined`), `isTrusted` when someone acted, and `offPath` when nothing moved |
| `step_error`  | `stepId`, `stepKind`, `errorKind` and `marker`, and for a marker that is wrong `value`, `problem` (`missing`, `wrong_kind` or `repeated`) and `found`              |
| `confirm`     | `stepId`, `level` and `answer` (`confirmed`, `declined` or `stale`)                                                                                                |
| `run_ended`   | `path`, `goal` and `ms`, and where they apply `stepId`, `reason`, `errorKind`, `marker` and `report`                                                               |

`channel` says what drove the run: `page` when nobody performed it, `webmcp`, `url` (a link), `bot`
or `test`. A run that a call joins takes that call's channel from there on. No event says who did
one step: `isTrusted` is the browser's word on whether a person's own input did it, such as the
user's answer at a `confirm`. A `step_error` with `rejected` is the site refusing an input: the run
stays at the step, and no `transition` is raised for it.

No event holds a value or the site's message, and of a response only the fields the goal's
`report` names, on `run_ended`.

**Across pages.** The observer saves the run to `sessionStorage` (`stephook.run.<journey id>`)
each time it moves and when the page unloads, and the next page goes on with it: same run id, same
channel, and the settings it started on (`RunKeep` in `src/seams.ts`). Leaving a page ends nothing.
The page that loads next decides from when something last happened: past the step's `maxGap` the
run ends `abandoned` as stale, once. A run kept by another version of the journey ends with
`reason: 'journey_changed'`. An entry that can't be read is dropped, and nothing is thrown. What is
saved holds no value anyone typed, and it is removed when the run ends.

A click or a confirmation often is what loads the next page, before this one could see its effect. It
is saved with the run, and counts on the next page only if the address changed or its element is
gone: a reload, or a form the site sent back, approves nothing. The run is saved on every `pagehide`,
also when the browser keeps the page in its back-forward cache. A page that comes back from there
drops what it remembers and goes on from what was saved.

A `waitFor` with `{ url }` is done when the visitor is on that page. A call performed on one page is
rejoined by a call with the same arguments on the next.

Not yet: markers inside a shadow root or an iframe are not found.

## Tools for the page's own code

`src/adapters/tool.ts` turns a journey into one tool: what an agent reads (`describe`), whether a call can
do something on this page (`isUseful`) and the call. `stephook.tools()` hands it to the page's own code, and
the WebMCP adapter registers the same one, so WebMCP is a switch (`expose`) on a tool that is there anyway.

- `tools()` lists every running journey with a name and a description that is useful on this page,
  exposed or not. When two share a name, an exposed one keeps it.
- It waits for the bundle, for what tells agents from people and for the `debug` checks, so a chat's
  first message has its tools. It never rejects: what goes wrong is an `sdk_error` with `during: 'tools'`.
- A call answers at a `confirm` with `waiting_for_confirmation`, as WebMCP's does, runs on the channel
  `bot` and raises `tool_call`.
- The code is a chunk of its own, loaded by the first `tools()` or the WebMCP adapter.

## The WebMCP adapter

`src/adapters/webmcp` offers each journey to agents as one [WebMCP](https://webmachinelearning.github.io/webmcp/)
tool. It is its own chunk, loaded when a journey exposes it.

- **The tool is there where it can do something.** With a `start`, it is offered on that page, and on
  any other while a run is active, a call is being answered or an agent is owed a result
  (`RunKeep.owed`: it was told to call again once the user has confirmed). `src/adapters/route.ts`
  hears of route changes from the browser's Navigation API, or looks at the address where there is
  none. It never wraps `history`. Coming back to the page raises no second `connection` event.
- **The tool is the page.** A call fills, chooses and clicks the marked elements, one step at a
  time, with the events a person's input fires. It uses a control only when a person could: not while
  it is missing, hidden, disabled or covered. It never calls the site's API or code, and never
  changes the page in any other way.
- **One element per marker.** If a person can see two separate elements with a step's marker, one may
  be a copy in content a visitor wrote, so the tool uses neither and the step fails as
  `not_operable`. Hidden ones don't count. This can't tell when the copy is the only one showing, so
  **remove `data-stephook` from HTML your users write**: many sanitizers keep `data-*`
  attributes.
- **The observer does the rest.** The adapter reads the run to know what comes next, and waits for it
  to move. Without an observer, nothing happens after the first step.
- **What agents read** is the resolved tool name and description, so settings change them. The
  tool is offered again when they do. Argument descriptions are the journey's own; an argument
  without one gets its title, or its id.
- **Every call answers** with a `status`:

  | `status`                   | What it means                                                                                                           |
  | -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
  | `completed`                | Every step was done. `goal` says whether the goal was met. `results` has the `read` values and `report` the goal's.     |
  | `rejected`                 | The site refused a value. `error` names the argument, with the site's own message. A corrected call goes on from there. |
  | `waiting_for_confirmation` | The run is at a `confirm`. The tool never touches that control. A call after the user has answered goes on.             |
  | `failed`                   | `error.kind` is `not_found`, `not_operable`, `timeout` or `unexpected`, with the step.                                  |
  | `declined`, `abandoned`    | The person said no at a `confirm`, or the visit ended first.                                                            |
  | `not_run`                  | The page was left as it was. `error.kind` is `invalid_arguments`, `not_started`, `busy`, `cancelled` or `turned_off`.   |

- **Events**: `connection` says whether the tool is offered (`ok`), with what answers as `binding`
  (the browser's own WebMCP is `native`, else the `polyfill`) or the `reason` it is not; `tool_call`
  has the `status`, the `goal` once the run is over, and the `errorKind` and `stepId` of an error,
  never its message.
- **No WebMCP in the browser?** The [official polyfill](https://github.com/w3c-oss/webmcp-polyfill) is
  loaded, unmodified, as another chunk. Scripts and extensions that read the page's tools can then
  find them. WebMCP needs HTTPS or localhost.

To try it in Chrome, turn on `chrome://flags/#enable-webmcp-testing`, or start Chrome 159 with
`--enable-features=WebMCP`.

`src/adapters/connection.ts` is the seam for another protocol: `webmcp/connection.ts` is the only file
that names WebMCP's API.

## Links

A journey whose `expose` lists `url` can be opened by link: `/book#sh.journey=<id>&sh.<argument>=<value>`,
or `/#/book?sh.journey=…` on a site that routes with `#`.

- `src/link/read.ts` is on every page and only reads. It runs as the SDK module loads, before a
  router can drop the hash, takes the `sh.` names out of the address bar with `replaceState`, and
  keeps the rest of the hash and the history entry's state. It reads nothing in another site's
  frame.
- The shell holds a link until its journey is registered, ready and attached, for at most 10
  seconds, and says why with `link_ignored` when a link is left alone.
- `src/link` is the adapter: a chunk of its own, loaded only where a journey is offered by link. It
  checks the journey starts on this page (`start`), then calls the code that performs with the
  link's values.
- A call from a link differs from any other in four ways. It fills every value that is right and
  leaves the rest (`sortArgs`). It waits at a field the user has to fill. It never fills a field
  for a password, a payment detail or a one-time code (`isSecret`). And it returns at every
  `confirm`, whatever settings say: a link never submits.
- The values a later page still has to fill are kept with the run (`RunKeep.link`), so they cross a
  page load in `sessionStorage` and go when the link is done or the run ends.

| Event             | Fields                                                                       |
| ----------------- | ---------------------------------------------------------------------------- |
| `partial_fill`    | `missing`, `invalid`, `ignored` (argument names), `unknown` (a count), `via` |
| `link_performed`  | `status`, `goal`, `ms`, and on an error `errorKind` and `stepId`             |
| `link_ignored`    | `reason`                                                                     |
| `unknown_journey` | `name`: the id the link named if it could be a journey's, or `invalid`       |

No event holds a value or the link.

## Performing a journey

`src/perform` does a journey's steps on the real page: it fills and clicks the marked elements, and
the observer follows as it follows anyone. Every way in calls it: the link adapter and the WebMCP
adapter. It is a chunk of its own, loaded the first time a journey is performed, and it names
no protocol.

`stephook.journey(id).perform(args, options)` calls it by the journey's id. Use it in tests:

```ts
const result = await stephook
  .journey('book-visit')
  .perform({ day: '2027-03-01', service: 'cut' }, { channel: 'test' });
// { status: 'completed', goal: 'met', results: { reference: 'R-204' } }
```

- `args` are checked against the `fill` and `choose` schemas first. A wrong one answers `not_run`
  and touches nothing.
- At a `confirm` it waits until the user answers on the site's own control. It never operates that
  control, and nothing skips it. The WebMCP tool answers `waiting_for_confirmation` there instead.
- It resolves with `status` (the run's path, `rejected` or `not_run`), `goal`, `results`, `report`
  and `error`, and never rejects. After `rejected`, a call with a corrected value goes on.
- `options.signal` stops the call and leaves the run. `options.channel` is `bot` (the default) or
  `test`.
- A journey that is not registered answers `not_run` with `not_registered`, and one that settings
  turn off with `turned_off`.

### Variables

A `fill` or `choose` step with a `variable` takes the page's value (`#own` in `perform/call.ts`).
Without `override` it is not an argument: `collectArgs` leaves it out, a call that gives it is
refused, and a link's value for it is dropped and told as `ignored`.

- The value is read when the field is filled, checked against the step's schema, and never put into
  a secret field or a checkbox. Text that is already in the field stays.
- With none, a link waits at the field. An agent's call waits 3 seconds (an optional step does on
  every way in), then answers `waiting_for_confirmation`: the user fills it in.
- A `variable` event says what came of the step. The last one of a run stands.
- When the site refuses the value, neither its message nor the control's is passed on: both can
  quote it.

## The statechart interpreter

`src/engine` runs the machine that `compileJourney` from `@stephook/protocol` makes from a
journey. It is internal: the SDK calls it through the `JourneyEngine` seam (`createMachine`, then
`send`, `subscribe`, `snapshot`, `restore` and `stop` on the run), so another interpreter could
stand in.

It reads only `stephook.machine/v0` and runs one fixed shape: one state per step, one timer per
state and the four final paths. There are no parallel or history states and no dependencies.

- **One writer.** The observer holds the run and is the only one that sends events. An adapter gets
  `run.view`, which has `snapshot` and `subscribe` and no way to change the run: it paces itself by
  the current state and acts on the page, where the observer sees it.
- **Events.** `done` (at a `read`, with the element's text as `value` when an agent will get it),
  `error` with a step error kind, `approve` and `decline` at a `confirm`, `seen` with the visible
  markers at a `branch`, then `goal.met`, `goal.failed`, `abandon` and `activity` at any step. An event naming a
  step the run is not at is ignored. A step event sent to the run carries the channel as `actor`, such as `webmcp`, when a
  call performed the action, and no actor otherwise. That stays inside the SDK: no event the page raises has it.
- **Steps that may be skipped.** A state marked `optional`, or `required: false`, still waits for
  its event. The observer sends `done` (or `approve`) once it sees the step was passed over.
- **Errors.** `rejected` keeps the run at its step with the site's message in `context.rejected`,
  so the input can be corrected. The message is for the adapter to return to the agent: it goes as
  soon as the run moves, and must not be sent in an event. Every other kind ends the run as
  `failed`, with the kind and the marker in `context.error` and the step in `context.step`.
- **Path and goal.** A run ends on one path: `completed`, `declined`, `abandoned` or `failed`. Its
  goal is kept beside it in `context.goal`: `met`, `not_met` or `unknown`. `goal.met` and
  `goal.failed` are recorded at any step and never end the run there, and nobody is notified, as the
  run enters no state. `not_met` becomes `met` when the goal is met later; `met` stays. Past the last
  step the run waits for the goal, and ends as `completed` on either event, when the visit ends or
  when the wait runs out. A run that knows its goal when it gets there ends at once.
- **A `read` the journey can do without** (`optional`) is passed over when its time runs out. Any
  other step fails with `timeout`.
- **Never breaks the page.** An error inside the interpreter is caught, reported once through the
  `report` option, and ends the run as `failed` with the kind `unexpected` and `internal: true`. A
  subscriber's error is reported, and the other subscribers and the run carry on.
- **Snapshots.** `snapshot()` is plain JSON; `restore()` continues a run of the same machine (same
  format and journey hash), its timer with the time it had left.

## Events

Every module emits through one bus (`src/events.ts`), which adds what every event carries: the
format's version, a random id, the time, the site key, the bundle in use, the SDK's version and how
it was installed, and the ids from `stephook.identify`. The types are `EventMap` in
`@stephook/protocol`, and its `event.v1.json` is what StepHook checks each event against. The tests
check every event they hear against it too.

- **`stephook.on(type, handler)`** is typed by the event's `type`, and `on('event', handler)` hears
  all of them. Augment `JourneySteps` in `@stephook/protocol` and `journeyId` and `stepId` are your
  own ids. A handler only listens: what it throws is reported once as an `sdk_error`.
- **`stephook.identify({ sessionId, personId })`** gives the ids your own analytics uses, so results
  can be joined with it. Each is a string of at most 128 characters. Never a name or an address.
- **`stephook.setVariable(name, value)`** gives what the page knows for the journeys that take it, and
  `clearVariables()` forgets it all. The shell holds the values in a `Map` and hands them to the
  performer alone, one name at a time, through `PerformContext.variable`. They go into a field and
  nowhere else: not into `memory.values`, a link's kept values, a saved run, a message or an event.
- **`pageVisitId`** is on every event: a random id made once for each load of a page and kept
  nowhere. It says which events came from one visit to a page, and nothing about the person.
- **What was thrown** is on `sdk_error` and `connection` as `error`, for handlers on the page only.
  It can hold anything, so StepHook receives its name alone, as `thrown`.
- **The beacon** (`src/beacon.ts`) exists only with a site key. It sends events as
  `{ "events": [...] }` with a `keepalive` `fetch`, as `text/plain` so the browser asks nothing
  first, to the `ingest` address of the checked bundle: as a run ends, when 50 events or 32 KB
  wait, five seconds after the first that waits, when the page is left, and when it is hidden. Until a bundle names an address the newest 200 events wait.
  Nothing is retried, and nothing is sent to an address that is not `https`,
  except on this machine. It is not `navigator.sendBeacon`, because on a page with the referrer
  policy `no-referrer` or `same-origin` Firefox and Safari send that with `Origin: null`, and StepHook
  keeps events only from the site's own hosts. Firefox before 133 has no `keepalive`, so it still
  gets `sendBeacon`.

## Site bundle

`src/bundle` fetches the site's bundle and decides whether to use it. It is internal, and `init`
starts it: `createBundleClient(options)`, then `get`, `subscribe`, `source`, `version` and
`refresh` on the client.

- **Where it comes from.** `https://cdn.stephook.com/v1/<siteKey>/bundle.json`. A site key belongs
  to one environment of a site, so there is nothing else in the address.
- **Journeys come with it.** The shell registers the bundle's journeys when it arrives. A later
  bundle removes the ones it no longer has and replaces the ones that changed. A journey that the
  page's own code registered first keeps its id, and the bundle's is reported as an `sdk_error`.
- **Never waits.** The client starts with nothing. `refresh()` checks the copy saved on an earlier
  page, and fetches the bundle in the background, with 3 seconds to arrive. `source` says which is
  in use: `stephook` (fetched on this page), `saved`, `local` or `defaults` (none).
- **The saved copy is checked too.** Any script on the site can write to its storage, so a bundle
  is saved with its signatures and checked again on each page. Until then, the copy can only stop
  journeys or stop offering them: its journeys, texts, names and confirmations wait. A copy that
  fails is ignored, its version too.
- **The last good copy.** When StepHook can't be reached, the page runs on the saved copy.
- **Two signatures.** A bundle is signed over its exact bytes with ES256 and ML-DSA-65. Every
  browser checks ES256. One whose own WebCrypto has ML-DSA-65 checks that too, and then both must
  verify. No cryptography library is loaded. The check is a separate chunk, loaded when a bundle
  arrives.
- **Rejected bundles change nothing.** A bad or missing signature, an unknown key, another site, a
  wrong shape or a version lower than one already applied is reported once through `onRejected`,
  and the bundle in use stays.
- **No site key, no request.** Without a `siteKey` nothing is fetched or read.
- **The browser's cache asks again.** The client sets no `If-None-Match` itself: on a request to
  another origin that header costs a preflight request on every page. The browser sends it from
  its own cache, so an unchanged bundle is one short answer.
- **In development.** `bundleUrl` names a bundle that `stephook dev` serves from this machine.
  Nobody signed it, so it is used only with `debug` on and on a page that is itself on this
  machine (`isLoopback`: `localhost`, `*.localhost`, `127.0.0.0/8`, `::1`). Anywhere else it is
  ignored with one warning, and the signed bundle is loaded. It is never saved.
- **For tests.** `@stephook/sdk/sign` makes keys (`createBundleKeys`) and signs a bundle
  (`signBundle`), on Node 24.7 or later.

StepHook's own public keys are in the SDK, ES256 and ML-DSA-65: the ones that sign today and the
next, and a second list with the keys for the global flag. A bundle signed by any other key is
rejected as `unknown_key`. Pass `publicKeys` only for a bundle that someone else signed, such as one
made in a test.

### Post-quantum ready

ES256 is not safe against a large quantum computer, and ML-DSA-65 is designed to be. **The
ML-DSA-65 signature protects only visitors whose browser checks it natively.** In the others, ES256
is the only check, so a quantum computer that can forge ES256 could forge a bundle for them.

`bundleVerifiers` in `src/bundle/verify.ts` maps each `alg` to the code that checks it:

- A browser that gains ML-DSA-65 starts to require it by itself, with no new release.
- Once every browser has it, a release removes its `isSupported`, and ML-DSA-65 is required
  everywhere. Bundles already carry both signatures, so nothing else changes.
- Another algorithm is another entry. A signature that an SDK has no key for is ignored, so bundles
  can carry it before the release that requires it.

The SDK's keys and the browser decide what is required, never the bundle, so a bundle can't ask
for less.
