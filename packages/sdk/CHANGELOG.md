# @stephook/sdk

## 0.2.0

### Minor Changes

- [#57](https://github.com/stephook/stephook-js/pull/57) [`64ddfdc`](https://github.com/stephook/stephook-js/commit/64ddfdcb71c635d6c5308cda7388473c1def140d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Events have a published format, and with a site key they are sent to StepHook.

  - `@stephook/protocol` has the type of every event (`EventMap`, `AnyEvent`), and
    `@stephook/protocol/validate` has `validateEvent`, `validateEventBatch` and the schema.
    `event.v1.json` is its JSON Schema. Every event carries `schemaVersion`, a random `eventId`, the
    site key, the bundle in use, the SDK's version and how it was installed.
  - Events are renamed to the names that are stored. `step` is now `transition`, with `stepId`,
    `from`, `to`, `cause` and `isTrusted`. `marker_error` and a refused input are `step_error`. A
    confirmation's answer is `confirm`. `link_opened` and `link_value_ignored` are `partial_fill`.
    `tool_registered` and `tool_unavailable` are `connection`. A link to a journey the site does not
    have is `unknown_journey`. `step` is `stepId` on every event.
  - No event has `actor` any more. A run's `channel` says what drove it, and `isTrusted` whether a
    person's own input did a step.
  - `run_ended` has `ms`, and `report` with the fields the journey's goal names.
  - `stephook.on` is typed by the event's type. Augment `JourneySteps` to have `journeyId` and
    `stepId` as your own ids.
  - `stephook.identify({ sessionId, personId })` adds your own analytics ids to every event.
  - With a site key, events are sent in batches of at most 50 events and 32 KB with
    `navigator.sendBeacon`, to the address the site's checked bundle names, when a batch fills and
    when the page is left. Without a site key, nothing is sent. What a handler gets as `error` is
    never sent: only its name, as `thrown`.

- [#61](https://github.com/stephook/stephook-js/pull/61) [`c4b3533`](https://github.com/stephook/stephook-js/commit/c4b3533006af774b0a973397347e46974ef57206) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The browser runtime takes journeys with JSON Schema only. The Standard Schema converter is no
  longer in the code a page loads.

  - `stephook.register` and `init({ journeys })` take `JourneyData`: a schema from a library such as
    Zod must go through `toJourneyData` first, in a test, the CLI or a build step.
  - `compileJourney`, `collectArgs` and `collectResults` take `JourneyData` and no longer convert.
  - `defineJourney` still accepts a journey written with library schemas, and returns it as it is.
  - A test fails the build if the converter reaches the code a page loads up front.

- [#55](https://github.com/stephook/stephook-js/pull/55) [`508e1c1`](https://github.com/stephook/stephook-js/commit/508e1c1fd9beb395e3f9e6850df1112693b1dcc9) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A journey can be offered by link: a page opened with the journey's values after the `#` is filled
  in, as far as the first confirmation.

  - **`expose: ['url']`**, and a new `start` on a journey: the path of the page it starts on, such as
    `/book`. Validation needs `start` and `tool` for a journey offered by link, rejects an argument
    named `journey` or `via`, and rejects a journey that changes something and has a way through it
    with no `confirm`. `intentWrites(intent)` says whether an intent changes something.
  - A link is `/book#sh.journey=<id>&sh.<argument>=<value>`, or `/#/book?sh.journey=…` on a site that
    routes with `#`. The SDK reads both, then takes the `sh.` names out of the address bar and leaves
    the rest of the hash and the history entry's state as they were.
  - **A link never submits.** It stops at the first `confirm`, even one that settings make not
    required. It fills every value that is right, waits at a field the user has to fill, and never
    fills a field for a password, a payment detail or a one-time code.
  - New events: `link_opened` (with the names of the arguments that were missing, invalid or for a
    secret field, and a count of unknown names), `link_value_ignored`, `link_performed` and
    `link_ignored` with a `reason`. None holds a value or the link. Runs have `channel: 'url'`.
  - A link's values for later pages cross a page load with the run, in the tab's `sessionStorage`,
    until the link is done. A value whose schema has `format: 'password'` or `writeOnly`, or whose
    field takes a secret, is never kept.
  - Settings can say how a site's links are written: `links: 'fragment' | 'hash-route'`. A page reads
    both whatever it says.
  - The code that acts on a link is a chunk of its own, loaded only where a journey is offered by
    link.
  - The script tag is one file with every part in it, so it now has a size limit of its own, 25 kB
    gzipped. What the npm build loads on every page keeps its limit of 20 kB.

- [#52](https://github.com/stephook/stephook-js/pull/52) [`6892b2a`](https://github.com/stephook/stephook-js/commit/6892b2aad0a55aa25bfef03fea64adfd318c34de) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A run that nobody comes back to now ends by how long nothing has happened at its step.

  - **`maxGap`** on any step, in milliseconds. Defaults by kind (`defaultMaxGaps`): 2 minutes for
    `fill`, `choose` and `click`, 5 for `confirm`, 10 for `waitFor`. A `read` and a `branch` have none:
    the gap of the step before carries on. There is no time limit for a whole journey.
  - When the gap runs out the run ends `abandoned`, with `reason: 'stale'` and the step in
    `run_ended`. Its goal stays what it was. A stale run is not resumed.
  - Any input on the page starts the gap again, on a marked element or not. The observer sends the
    run an `activity` event for it, a new kind of `StepEvent`.
  - An event for a step the run is not at still moves nothing. It is now counted in the run's
    `context.offPath`, and counts as activity.
  - A compiled step state has `maxGap`, and a run's snapshot has `activeAt` and `gap`.
  - A `confirm` no longer fails with `timeout` after 5 minutes while its control is on the page. Its
    timeout counts only while the page isn't ready, as for the other steps.
  - The SDK's fixed 5 minutes of idle time is gone.

- [#60](https://github.com/stephook/stephook-js/pull/60) [`882e17d`](https://github.com/stephook/stephook-js/commit/882e17dd5364674b115863e155f043fe45dcc3cc) Thanks [@spandrelsys](https://github.com/spandrelsys)! - New entry point `@stephook/sdk/testing`: Playwright helpers that test a journey in seconds, with no
  model and no network call to StepHook.

  - **`runJourney(page, id, args, { confirm, journeys })`** performs the journey on the `test`
    channel, presses the site's own control at each `confirm` (or declines), and resolves with the
    run's `path`, `goal`, the step it stopped at and, when a step could not use its element, the
    `data-stephook-key` and what was wrong with it.
  - **`expectJourney(run)`** has `toComplete()`, `toMeetGoal()` and `toBeDeclined()`. A failure names
    the journey, the step and the key that was missing or of the wrong kind.
  - **`openJourneyLink(page, url, { fields })`** opens a journey link and checks that the page was
    filled and that the run stopped at the first `confirm`, which it never presses.
  - `journeys` can be an array, a site bundle, a signed bundle as the CLI pulls it, or the path of a
    file. Nothing is fetched, and no signature is checked.
  - `@playwright/test` is an optional peer dependency. The entry point throws if a page loads it, and
    the browser entry holds none of its code. The helper needs `window.stephook` on the page, which
    the script tag sets.

- [#54](https://github.com/stephook/stephook-js/pull/54) [`60b9508`](https://github.com/stephook/stephook-js/commit/60b9508710e0197e4ebc8543767a5a2bc7e24ef7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A journey now goes on across page loads, as one run.

  - The SDK keeps a run's state in the tab's `sessionStorage` and picks it up on the next page: the
    same run id, channel and settings. It holds no value anyone typed, and it is removed when the run
    ends.
  - Leaving a page no longer ends a run as `abandoned`. The page that loads next decides: past the
    step's `maxGap` the run ends `abandoned` with `reason: 'stale'`, once. A visitor may take a
    detour to another page and come back.
  - A run kept by another version of the journey ends with `reason: 'journey_changed'`. A run
    finishes on the settings it started on.
  - **`waitFor: { url }`** waits for a page by its path, with `*` for one segment (`PageRef`). The
    step needs an `id`. A compiled `waitFor` state then has `url` and no `marker`.
  - A call that performed steps on one page is rejoined by a call with the same arguments on the
    next. The run's context lists the steps a call performed (`performed`).
  - A saved run that can't be read is dropped, with no error on the page.

- [#56](https://github.com/stephook/stephook-js/pull/56) [`f311146`](https://github.com/stephook/stephook-js/commit/f311146ba043d0f029af493a69a645b86985b921) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A site's journeys now come from StepHook, in one signed file: the site bundle.

  - **`SiteBundle`** in `@stephook/protocol`: a site's journeys, catalogs and briefs, their settings
    and what is stopped, with the number of the release (`version`, which only goes up) and a hash of
    the content (`configHash`). `validateBundle` checks one, and `bundle.v0.json` is its JSON Schema.
    They replace the settings file, `validateSettings` and `settings.v0.json`.
  - **Settings are part of the bundle.** `Settings` is now `{ links, journeys }`. The site, the
    environment, the version and the date are the bundle's. `paused` is gone: `killed.site` stops
    every journey, and `killed.journeys` stops the ones it lists.
  - **With a `siteKey`, the SDK loads the bundle** from
    `https://cdn.stephook.com/v1/<siteKey>/bundle.json`, checks its signatures, and registers its
    journeys. A page needs no journey in its own code. A later bundle removes the journeys it no
    longer has and replaces the ones that changed.
  - **The last good copy** is saved in the browser with its signatures and checked again on each
    page, so journeys keep running when StepHook can't be reached. Until it is checked, a saved copy
    can only stop journeys.
  - **`init` no longer takes `environment`, `settingsUrl` or `publicKeys`.** A site key belongs to one
    environment, and production bundles come only from StepHook.
  - **`bundleUrl`**, for development: a bundle served from your own machine. It is used, unsigned,
    only with `debug` on and on a page that is itself on `localhost`.
  - In `@stephook/sdk/sign`, `createSettingsKeys` and `signSettings` are now `createBundleKeys` and
    `signBundle`.

- [#58](https://github.com/stephook/stephook-js/pull/58) [`4065884`](https://github.com/stephook/stephook-js/commit/406588472c5f8a4ca57f0732ff8afda5bd30ccdc) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The WebMCP tool and a run that waits at a confirmation.

  - The call status `waiting_for_person` is now `waiting_for_confirmation`, in results and in the
    `tool_call` and `link_performed` events. A journey has one user, so the name no longer sets a
    person against an agent.
  - A tool call that comes after the user confirmed, when the run has already ended, answers with how
    that run ended and the values it read. It no longer answers that the task has not started.
  - The message at a confirmation tells the agent to tell the user and to call again with the same
    arguments.

### Patch Changes

- Updated dependencies [[`64ddfdc`](https://github.com/stephook/stephook-js/commit/64ddfdcb71c635d6c5308cda7388473c1def140d), [`c4b3533`](https://github.com/stephook/stephook-js/commit/c4b3533006af774b0a973397347e46974ef57206), [`508e1c1`](https://github.com/stephook/stephook-js/commit/508e1c1fd9beb395e3f9e6850df1112693b1dcc9), [`6892b2a`](https://github.com/stephook/stephook-js/commit/6892b2aad0a55aa25bfef03fea64adfd318c34de), [`c0cc9f5`](https://github.com/stephook/stephook-js/commit/c0cc9f5268c414c759cfc51a9000744f6a49fea9), [`60b9508`](https://github.com/stephook/stephook-js/commit/60b9508710e0197e4ebc8543767a5a2bc7e24ef7), [`f311146`](https://github.com/stephook/stephook-js/commit/f311146ba043d0f029af493a69a645b86985b921), [`4065884`](https://github.com/stephook/stephook-js/commit/406588472c5f8a4ca57f0732ff8afda5bd30ccdc)]:
  - @stephook/protocol@0.2.0

## 0.1.0

### Minor Changes

- [#8](https://github.com/stephook/stephook-js/pull/8) [`c53a7f9`](https://github.com/stephook/stephook-js/commit/c53a7f9e5d6790bc3f940a6880da36297585cb0c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A journey is offered to agents only when its `expose`, or settings, list a driver. Its tool's name
  and description come from settings, then from the journey's `tool`. An exposed journey with neither
  is observed but not offered, and the SDK reports an `sdk_error`.

- [#44](https://github.com/stephook/stephook-js/pull/44) [`1bfd505`](https://github.com/stephook/stephook-js/commit/1bfd50560f61ac2fec28ec26a738d31ccc177f46) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Steps find elements by `data-stephook-key`, and by `data-stephook-value` where a key repeats.

  - A step names a key, or `{ key, value }` to pick one element among those that share a key. A
    compiled step state keeps the `value`.
  - A key is 1 to 64 lowercase letters, digits and hyphens. A step whose key can't name it (it
    starts with a digit or a hyphen) needs an `id`.
  - Validation rejects a role and name, `data-step` and any other way of naming an element, with a
    message that says what to use.
  - The SDK reads `data-stephook-key` on the page. `data-agent` is no longer read.
  - The element's kind is checked before a step is performed and while a run waits at it. An element
    of the wrong kind, a missing key, or two separate visible elements where one is needed fail the
    step, and a `marker_error` event says what was looked for and what was found. Another element is
    never used instead.
  - Radio buttons or checkboxes that share a key are one control for a `choose`. A `fill` can type
    into an element with `contenteditable`.

- [#13](https://github.com/stephook/stephook-js/pull/13) [`f1ecf1c`](https://github.com/stephook/stephook-js/commit/f1ecf1c57d58fd9e8333ab4edc879762f749b016) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The observer: it turns what happens on marked elements into step events, whoever acts, reports typed
  step errors, and watches for the goal. New events: `run_started`, `step` and `run_ended`. It never
  writes to the page.

- [#27](https://github.com/stephook/stephook-js/pull/27) [`881d0b1`](https://github.com/stephook/stephook-js/commit/881d0b1175edd18964b7359003a207849eafb9fd) Thanks [@spandrelsys](https://github.com/spandrelsys)! - One package, separate entry points: `@stephook/sdk/browser` is the runtime, `@stephook/sdk/server`
  holds server helpers and throws if loaded in a page, and the package root exports types only.
  `dist/browser.global.js` is a self-contained script-tag build that reads its site key from
  `data-site-key`, for sites without a build step. Import `stephook` from `@stephook/sdk/browser`.

- [#49](https://github.com/stephook/stephook-js/pull/49) [`c3d0bf0`](https://github.com/stephook/stephook-js/commit/c3d0bf032b9b78064d902541c953126c851dd8c7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - One function now performs a journey for every way in, and every run records what drove it.

  - **`stephook.journey(id).perform(args, options?)`** does a journey's steps on the real page. It
    checks `args` first and touches nothing when they are wrong, waits at a `confirm` for the user to
    answer on the site's own control, and resolves with the run's path as `status`, its `goal`, the
    `read` values, the goal's `report` and any error. It never rejects. `options.signal` stops the
    call and leaves the run. New types: `JourneyHandle`, `PerformOptions`, `PerformResult`,
    `PerformStatus`, `PerformError` and `PerformErrorKind`.
  - The code that performs is a file of its own, loaded the first time a journey is performed. The
    WebMCP adapter calls it and no longer carries it.
  - **Channel.** `run_started`, `step`, `run_ended` and `marker_error` carry `channel`: `page`,
    `webmcp`, `url`, `bot` or `test` (`runChannels`, `RunChannel`, `PerformChannel`). `perform` runs
    as `bot` unless `options.channel` is `test`.
  - A `step` event's `actor` is now the channel that did the step, or `page` when it was done on the
    page itself. `run_ended` no longer has an `actor`.
  - New error kinds for a call that did not run: `not_registered` and `turned_off`. A tool call cut
    short because its journey was turned off now answers `turned_off`, not `cancelled`.

- [#16](https://github.com/stephook/stephook-js/pull/16) [`57eb4ec`](https://github.com/stephook/stephook-js/commit/57eb4ec9c8487470e4a89288f7a40e3af60ea08c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A copied marker can't take an agent's input or the user's approval. If two separate elements with
  a step's marker are visible, the WebMCP driver uses neither and a `read` returns neither: the step
  fails as `not_operable`. A confirmation counts only inside the one element with its marker.

- [#46](https://github.com/stephook/stephook-js/pull/46) [`a844036`](https://github.com/stephook/stephook-js/commit/a8440360afe2494bd90eaae4dd82f861e886b2d1) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A run records how the journey went and whether its goal was met, as two separate facts.

  - **Path:** `completed`, `declined`, `abandoned` or `failed` (`runPaths`, `RunPath`). These are the
    machine's final states. `completed` means every required step on the branch taken was finished.
  - **Goal:** `met`, `not_met` or `unknown` (`runGoals`, `RunGoal`), in the run's `context.goal`.
  - Meeting the goal never ends a run early. It is recorded at whatever step the run is at, and the
    run ends once its steps are done.
  - The outcomes `succeeded`, `person_declined`, `handed_over`, `abandoned` and `wrong_outcome`, the
    `goal_after_handover` state and the handover timeout are gone. `outcomes`, `Outcome` and
    `HANDOVER_STATE` are no longer exported.
  - `run_ended` carries `path` and `goal` in place of `outcome`. A tool call answers with the path as
    its `status` and a `goal`, and `tool_call` carries both.
  - Fixed: a response that failed the goal ended the run at once. It is now recorded as `not_met`
    and the run goes on, so a corrected form sent again can still meet the goal.
  - Fixed: an optional `read` failed the run when its element never appeared. It is now skipped.

  Success is not stored. It is a view of the two facts: the goal was met, or the path was completed
  and the goal met.

- [#9](https://github.com/stephook/stephook-js/pull/9) [`17885c1`](https://github.com/stephook/stephook-js/commit/17885c1e15c107ec6a6f38068587f448eb7e98a6) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The SDK's shell: `stephook.init`, `stephook.register` and `stephook.on`, running on the statechart
  engine and the settings client, with the seams for the observer and agent drivers. Two journeys with
  the same tool name are reported, and only the first is offered to agents.

- [#10](https://github.com/stephook/stephook-js/pull/10) [`629bda5`](https://github.com/stephook/stephook-js/commit/629bda5183a5dd36d1c039c917d90bb1eafe8572) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The settings file, which changes what agents see without a release. `@stephook/protocol` has its
  types, `settings.v0.json` and `validateSettings`. `@stephook/sdk/sign` has `createSettingsKeys` and
  `signSettings`, which signs with ES256 and ML-DSA-65. Every page checks ES256, and a browser with
  native ML-DSA-65 requires that signature too.

- [#15](https://github.com/stephook/stephook-js/pull/15) [`d53bad6`](https://github.com/stephook/stephook-js/commit/d53bad6681162df52120386f3942fc6d361fe97c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The settings saved in the browser are checked like a fetched file: they keep their signatures, and
  until those are verified they can only stop journeys. A saved copy that a script on the page changed
  is ignored, and can't block a later file.

- [#12](https://github.com/stephook/stephook-js/pull/12) [`0ac3b59`](https://github.com/stephook/stephook-js/commit/0ac3b592e68340ea78fb586b813859ec913cb8e6) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The WebMCP driver: each journey that exposes `webmcp` is offered to agents as one tool, which acts
  only through the page's own controls. A value the site refuses comes back to the agent with the
  site's message, and a corrected call goes on from there. Where the browser has no WebMCP, the
  official polyfill is loaded.

### Patch Changes

- [#30](https://github.com/stephook/stephook-js/pull/30) [`74e7c1e`](https://github.com/stephook/stephook-js/commit/74e7c1e2417937c8df5df20cf86eece523ed57d3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `expose` lists adapters, not drivers: the type is now `Adapter` and the list `adapters`, and the
  schema descriptions and errors say "adapter". `Driver` and `drivers` remain as deprecated aliases.

- [#34](https://github.com/stephook/stephook-js/pull/34) [`a7cd74e`](https://github.com/stephook/stephook-js/commit/a7cd74ec13b00324f1d40e7b0c6472a100264903) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Without a site key or a settings URL, the SDK makes no network request, to StepHook or anyone else,
  and events go only to `stephook.on` handlers. A test now checks this in Chromium, Firefox and
  WebKit.
- Updated dependencies [[`74e7c1e`](https://github.com/stephook/stephook-js/commit/74e7c1e2417937c8df5df20cf86eece523ed57d3), [`5e6f3ba`](https://github.com/stephook/stephook-js/commit/5e6f3bad0c9e6daa2a76bba193fb842fec2716f5), [`14d6849`](https://github.com/stephook/stephook-js/commit/14d684996d214adea9315dcd81daab58c13c0c43), [`c72022e`](https://github.com/stephook/stephook-js/commit/c72022eab8cec3cdd823ca3cede3b4eb02553699), [`e5f9e43`](https://github.com/stephook/stephook-js/commit/e5f9e433989c62fec1dd91ea735084ec7657d0de), [`1bfd505`](https://github.com/stephook/stephook-js/commit/1bfd50560f61ac2fec28ec26a738d31ccc177f46), [`2337a5e`](https://github.com/stephook/stephook-js/commit/2337a5e1dbb3a866e6e4f297c06b2d52f7f70002), [`c3d0bf0`](https://github.com/stephook/stephook-js/commit/c3d0bf032b9b78064d902541c953126c851dd8c7), [`84d6ada`](https://github.com/stephook/stephook-js/commit/84d6ada800bdae945c12c5fb2d397530c1b52d6a), [`fcead7d`](https://github.com/stephook/stephook-js/commit/fcead7da36c5b129a9e8164879fe69573d88a863), [`a844036`](https://github.com/stephook/stephook-js/commit/a8440360afe2494bd90eaae4dd82f861e886b2d1), [`629bda5`](https://github.com/stephook/stephook-js/commit/629bda5183a5dd36d1c039c917d90bb1eafe8572)]:
  - @stephook/protocol@0.1.0
