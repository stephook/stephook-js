# @stephook/sdk

## 0.14.2

### Patch Changes

- [#212](https://github.com/stephook/stephook-js/pull/212) [`3f6f056`](https://github.com/stephook/stephook-js/commit/3f6f056c5aa92e81e6571c3bb5a161d4d126838d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `readPage` in `@stephook/sdk/testing` also gives an element's label, or the words on a button.

## 0.14.1

### Patch Changes

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - When a call finds that the customer changed, the SDK also empties the fields that still show what an agent typed for the one before. What a person typed stays.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A page with a site key no longer runs the journeys of another project whose `stephook dev` is running. It loads its own site's published journeys, and the dev overlay and the console name the project. `stephook dev` says which project it serves.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The dev overlay shows the StepHook logo in place of plain text, in the current brand colours.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The dev overlay says whether the draft or the release you pulled is still the newest in StepHook. `stephook dev` asks StepHook with your sign-in, at most once a minute and only while the overlay is open. It never pulls by itself, and signed out or offline it says nothing.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The dev overlay says where the page's journeys come from: a local draft, the draft or the release you pulled, with the site's name and the time, or what StepHook serves now. `stephook dev` tells it, so update both.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - While a run waits for the user's yes, the answer to an agent says which fields the page has lost, such as after a page load. It asks the agent to fill them in again first, and not to ask the user to confirm an empty form.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A second run on the same page ends `met` when the page sets the goal's marker again, also when the element from the first run was still there. Before, it ended `unknown`.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The script tag is about 0.4 KB smaller: code it had twice, or never used, is gone.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `init` warns in the console of an option it does not have, such as a site key inside `config`, instead of ignoring it in silence.

## 0.14.0

### Minor Changes

- [#207](https://github.com/stephook/stephook-js/pull/207) [`77de882`](https://github.com/stephook/stephook-js/commit/77de8821f0dec0a0032255a46dbbc6c0bf5f3f4e) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Agents can ask how a tool is going. While a call's run is going on, the page has a second tool, named after the first with `_status` at its end. It takes nothing, changes nothing and starts nothing, and gives the same `status` however often it is asked. Before, an agent had to repeat its call, which could start the task a second time.

  What the user changes on the page now stands against any call, unless the call names the argument in `replace`. Answers list what the user changed in `changedByUser`. While a run waits for the user, a tool requires only the arguments of the steps that are left.

  `CallStatus` has a new value, `ready_to_continue`: the user is done, and there are steps left. The script-tag build is about 0.8 kB larger.

### Patch Changes

- [#204](https://github.com/stephook/stephook-js/pull/204) [`0a07c27`](https://github.com/stephook/stephook-js/commit/0a07c27390ae0bf56b94a0facf0b18d90facfba7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - What the user changes on the page stands. When a user corrected a field that a call had filled in, the next call with the same arguments put the old value back. Now their value stays, also after the page loads again, and the answer's `message` names the field they changed, never its value.
- Updated dependencies [[`9ea9034`](https://github.com/stephook/stephook-js/commit/9ea9034176de70231bcb200f6bd92039039e0d8f)]:
  - @stephook/protocol@0.11.2

## 0.13.1

Not published on npm. Its changes are in 0.14.0.

### Patch Changes

- [#201](https://github.com/stephook/stephook-js/pull/201) [`a1c6248`](https://github.com/stephook/stephook-js/commit/a1c624844e934052dcfaa5821ecf70af8d32458a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - When the page loads again while a tool waits at a confirmation, the next call also fills in the fields that take their value from a variable. Before, those stayed empty.

## 0.13.0

Not published on npm. Its changes are in 0.14.0.

### Minor Changes

- [#196](https://github.com/stephook/stephook-js/pull/196) [`d095be0`](https://github.com/stephook/stephook-js/commit/d095be045b7fac81f3287925a0f7021688225b7f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - **Breaking: the SDK is now `init`, `tools`, `callTool` and `on`.** [Upgrade guide](/changelog/upgrade/0-14-0/).

  - **StepHook keeps no value of a variable.** Give `init` a function for each: `variables: { phone: async () => (await getCurrentUser())?.phone }`. StepHook asks it each time it fills in a field, so after a sign-out there is nothing to clear, and the next person's form can't get the last one's details. `setVariable` and `clearVariables` are gone.
  - **If the customer changes while a journey is going on, the run stops.** StepHook takes back what it filled in, and never puts the details of two people in one form.
  - **`identify` is a function in `init`,** asked for each event: `identify: () => ({ sessionId, personId })`. An id may be a number, and one with an `@` in it is left out.
  - **`stephook.callTool(name, args, { signal })` calls a tool.** `stephook.tools()` returns plain data, with no `call` on each tool. Calls take turns, and a name the page doesn't have is answered, not thrown.
  - **`register` is gone.** A site's journeys come from StepHook.

### Patch Changes

- Updated dependencies [[`d095be0`](https://github.com/stephook/stephook-js/commit/d095be045b7fac81f3287925a0f7021688225b7f)]:
  - @stephook/protocol@0.11.1

## 0.12.0

### Minor Changes

- [#187](https://github.com/stephook/stephook-js/pull/187) [`3b1edc2`](https://github.com/stephook/stephook-js/commit/3b1edc2c7a08980e530bc13b5a76bf37ce53075b) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook.tools()` gives your own chatbot the tools your product team built for the page: a name, a description, a JSON Schema and a `call` function for each. It works with any model and needs no WebMCP. Where the user has to confirm, `call` answers `waiting_for_confirmation` straight away instead of waiting. WebMCP registers the same tools, where it is turned on.

- [#190](https://github.com/stephook/stephook-js/pull/190) [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Links to journeys, briefs and catalogs are gone. A journey is a tool: your own chatbot gets it from `stephook.tools()`, and agents in the browser get it over WebMCP where your product team turns that on.

  - **Format:** `expose` takes `webmcp` only, a `choose` step has no `from`, and settings have no `links`. `renderBrief`, `checkBrief` and the brief and catalog schemas are removed. The SDK ignores all of these in a bundle made before.
  - **SDK:** `@stephook/sdk/server` and `openJourneyLink` are removed. A `choose` step still matches an option by its `data-stephook-id`. A page with `#sh.journey=…` in its address opens as any other page.
  - **One way to run a journey:** `stephook.journey(id).perform()` is removed. Use the tools of `stephook.tools()` in your own code, and `runJourney` from `@stephook/sdk/testing` in tests.
  - **CLI:** `stephook brief`, `dev --host`, `drafts --kind`, the `llms_txt` tool and the `link-` and `llms-` checks are removed. A new check, `secret-field`, fails a journey that takes a password, payment detail or one-time code.

  To upgrade, remove the route that serves your briefs and `briefPrefix` from `stephook.config.ts`.

### Patch Changes

- [#190](https://github.com/stephook/stephook-js/pull/190) [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `runJourney` and `stephook try` say when the page loaded again while a journey ran, for example because a dev server reloaded it. Before, they failed with "Cannot read properties of undefined".

- [#189](https://github.com/stephook/stephook-js/pull/189) [`04eb6c1`](https://github.com/stephook/stephook-js/commit/04eb6c15eab3b0cc894d37bff0a9613e3da5b21d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The README opens with what StepHook is: tools for chatbots and AI agents, built out of the website
  you already have.
- Updated dependencies [[`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450)]:
  - @stephook/protocol@0.11.0

## 0.11.0

### Minor Changes

- [#184](https://github.com/stephook/stephook-js/pull/184) [`f2ab9b6`](https://github.com/stephook/stephook-js/commit/f2ab9b6cc51f865742918a0a5a16ee6b1feedf6c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The old attribute names, `data-stephook-key` and `data-stephook-value`, no longer work. Use `data-stephook` and `data-stephook-id`, which `@stephook/sdk` has read since 0.9.0. What they hold stays the same. The check `marker-old-name` is gone.

### Patch Changes

- Updated dependencies [[`f2ab9b6`](https://github.com/stephook/stephook-js/commit/f2ab9b6cc51f865742918a0a5a16ee6b1feedf6c)]:
  - @stephook/protocol@0.10.0

## 0.10.0

### Minor Changes

- [#178](https://github.com/stephook/stephook-js/pull/178) [`eaef01b`](https://github.com/stephook/stephook-js/commit/eaef01bc75d41c466fb4fb3e9b5d099df1d98f05) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `@stephook/sdk/testing` has `readPage`, which the StepHook CLI uses to list the markers on a page by the SDK's own rules. Nothing changes in what a page loads.

## 0.9.0

### Minor Changes

- [#175](https://github.com/stephook/stephook-js/pull/175) [`70b6493`](https://github.com/stephook/stephook-js/commit/70b6493833eb253175f68f75446303ebd7c010d2) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The two attributes have shorter names: `data-stephook` names an element, and `data-stephook-id` says which one it is where the name repeats. The old names, `data-stephook-key` and `data-stephook-value`, still work, but a later release will stop reading them.

### Patch Changes

- Updated dependencies [[`b20ce3e`](https://github.com/stephook/stephook-js/commit/b20ce3ee584580da2d38954eb6b165d50c3d37f7), [`70b6493`](https://github.com/stephook/stephook-js/commit/70b6493833eb253175f68f75446303ebd7c010d2)]:
  - @stephook/protocol@0.9.0

## 0.8.0

### Minor Changes

- [#171](https://github.com/stephook/stephook-js/pull/171) [`7f8267e`](https://github.com/stephook/stephook-js/commit/7f8267ed00e603a5456a0d0d49f3675ca56ebb74) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A page on your own machine runs local drafts with no site key: the SDK asks `stephook dev` for them. A page anywhere else is unchanged.

  - A journey from StepHook, or from `stephook dev`, now wins over one with the same id passed to `init`.
  - The dev overlay says each step in a plain sentence, and copies what went wrong for your coding agent.
  - `serveLocalBundle` finds your drafts or what you pulled by itself, and `runJourney` reads the confirmations from the same file, so neither needs a path.
  - `runJourney` takes `confirm: 'stop'`, which ends the run at the first confirmation.

### Patch Changes

- Updated dependencies [[`7f8267e`](https://github.com/stephook/stephook-js/commit/7f8267ed00e603a5456a0d0d49f3675ca56ebb74)]:
  - @stephook/protocol@0.8.0

## 0.7.1

### Patch Changes

- [#167](https://github.com/stephook/stephook-js/pull/167) [`9fcd8ba`](https://github.com/stephook/stephook-js/commit/9fcd8ba80d8108f3af1c65c3a9e6dfdc906d588d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - - A person who opens a journey link is no longer counted as `likely_agent` because the SDK filled in the form. With a targeting rule for likely agents, that also stopped the link half-way.
  - The browser's autofill no longer causes an error in the page's console, from a `keydown` event with no key.
  - A journey whose `start` page or `waitFor` address has letters such as `é` is now found on that page.
  - An argument whose `pattern` is not a valid regular expression no longer fails every call: the pattern is left out, and the site checks the value.
  - `openJourneyLink` in `@stephook/sdk/testing` no longer misses events when the page before had already said more than the new one.
- Updated dependencies [[`9fcd8ba`](https://github.com/stephook/stephook-js/commit/9fcd8ba80d8108f3af1c65c3a9e6dfdc906d588d)]:
  - @stephook/protocol@0.7.1

## 0.7.0

### Minor Changes

- [#158](https://github.com/stephook/stephook-js/pull/158) [`a460f9d`](https://github.com/stephook/stephook-js/commit/a460f9d44fe9901486d1f3a0a906af11e680b6a3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Variables: a journey can fill in what the page already knows, such as the signed-in customer's phone number.

  - Your code sets one with `stephook.setVariable('phone', user.phone)`, and forgets them all with `stephook.clearVariables()`. The value goes into the field. It is never stored, never in an event and never in an answer to an agent.
  - A `fill` or `choose` step takes it with `variable: 'phone'`. The step is then not an argument, and a link's value for it is left out. With `override: true` a link or an agent may give another value.
  - A new event, `variable`, says whether a step used its variable, and never the value.
  - `stephook register` reports the names of the variables your code sets. `stephook check` fails when a live journey uses one your code doesn't set.
  - An SDK or a CLI from before this release doesn't know the field: update them before a journey uses a variable.
  - A run kept for the next page no longer holds the site's own message about a value it refused.

### Patch Changes

- Updated dependencies [[`a460f9d`](https://github.com/stephook/stephook-js/commit/a460f9d44fe9901486d1f3a0a906af11e680b6a3)]:
  - @stephook/protocol@0.7.0

## 0.6.1

### Patch Changes

- [#151](https://github.com/stephook/stephook-js/pull/151) [`908073a`](https://github.com/stephook/stephook-js/commit/908073a44d7684206b974b0bff3db1ac675b907a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Results from Firefox and Safari are no longer lost on a page that hides its referrer, with the referrer policy
  `no-referrer` or `same-origin`. Those browsers left the site's address out of the events they sent, so StepHook could
  not tell which site they came from and dropped them. Events now also leave without cookies.

## 0.6.0

### Minor Changes

- [#140](https://github.com/stephook/stephook-js/pull/140) [`6b4e6f8`](https://github.com/stephook/stephook-js/commit/6b4e6f8d60b3307377f43a6ef89a05329526a66c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A journey's WebMCP tool is offered only where it can do something. When the journey has a `start`, agents find the
  tool on that page, and on any other page while a run of it goes on or a result is still owed. It follows client-side
  routers as well as page loads. A journey with no `start` is offered on every page, as before.

  Three faults in journeys that cross page loads are fixed:

  - A run stopped at the click that led to the next page in any browser that keeps pages for the back button, which
    Chrome, Edge, Firefox and Safari do by default. The run now goes on, and going back no longer brings back an old one.
  - An approval was lost when the site's own button loaded the next page, so the run never completed.
  - An agent told to call again after a confirmation could not get the result once another page had loaded.

  On a site that routes with `#`, a `waitFor` with a `url` is matched against the route inside the hash. A journey that
  starts on `/` no longer takes every page for its start page when a link is opened.

### Patch Changes

- Updated dependencies [[`6b4e6f8`](https://github.com/stephook/stephook-js/commit/6b4e6f8d60b3307377f43a6ef89a05329526a66c)]:
  - @stephook/protocol@0.6.1

## 0.5.1

### Patch Changes

- [#128](https://github.com/stephook/stephook-js/pull/128) [`8c267b4`](https://github.com/stephook/stephook-js/commit/8c267b406631cd6f281b8fefbe26e53d66a04f94) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Each package's README now says in one paragraph what the package is for and links to the full example in the repository's README. `stephook init` prints the script tag for SDK 0.5.0. It printed 0.3.0, which can't use the journeys StepHook publishes.

- [#132](https://github.com/stephook/stephook-js/pull/132) [`f318f00`](https://github.com/stephook/stephook-js/commit/f318f008ee1cd17dba655fdf78fb8ae18b800f98) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The rules about a journey are written once, in `@stephook/protocol`: `isStopped`, `exposeOf`, `isSecret`,
  `markersOf`, `isLoopback`, `originOf`, `kindsOf` and `locatorOf`. The SDK and the CLI use them, which fixes three
  faults in the CLI:

  - `stephook brief`, `stephook dev` and the lines for `llms.txt` treat every brief of a site that is stopped as a
    whole as not served, as the site does.
  - The MCP `context` tool, when it reads the pulled file, says a journey is `off` while the whole site is stopped.
  - The same tool lists every marker a journey uses, those of its branches, approvals and goal included.

- [#134](https://github.com/stephook/stephook-js/pull/134) [`a2c32a3`](https://github.com/stephook/stephook-js/commit/a2c32a3aa36d23cc1b9ec430da4f85df3ba71b5f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A tool no longer has to take a problem's `path` apart. Every `ValidationError` also has `at`, the same place as a
  list of keys, and a `code` that stays the same when its message is reworded (`validationCodes`). A `BriefError` has
  `at` too. `locateSteps` gives every step with its place and whether it is inside a branch, and `pathText` writes a
  place as text.

  - `stepId`, `locatorOf` and `markersOf` read an unfinished draft without throwing.
  - In the `path` of a journey's or an event's problem, a key that isn't a plain name is now quoted, as it already was
    in a bundle's: `$.steps[0].schema.properties["first name"]`.
  - The MCP `save_draft` tool returns the `code` of each problem.
  - The npm build of the SDK loads about 1 KB less on every page: the intent lists, which only the validator reads, are
    in a file of their own.

- Updated dependencies [[`8c267b4`](https://github.com/stephook/stephook-js/commit/8c267b406631cd6f281b8fefbe26e53d66a04f94), [`f318f00`](https://github.com/stephook/stephook-js/commit/f318f008ee1cd17dba655fdf78fb8ae18b800f98), [`a2c32a3`](https://github.com/stephook/stephook-js/commit/a2c32a3aa36d23cc1b9ec430da4f85df3ba71b5f)]:
  - @stephook/protocol@0.6.0

## 0.5.0

### Minor Changes

- [#120](https://github.com/stephook/stephook-js/pull/120) [`711c820`](https://github.com/stephook/stephook-js/commit/711c820262a73f21e284dd849e5200d2aa3fdfef) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Experiments: a journey's settings can try two to four descriptions of its tool against each other. The SDK gives each visit one of them at random and keeps it for the visit, and events carry its id as `variant`.

- [#119](https://github.com/stephook/stephook-js/pull/119) [`726f857`](https://github.com/stephook/stephook-js/commit/726f8574f0dd34c6894633a8e6f352e7d3aced4f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The SDK now holds StepHook's own public keys, ES256 and ML-DSA-65: the keys that sign site bundles
  today, the next ones, and the keys that sign the global flag. Until now both lists were empty, so
  every bundle StepHook served was refused as `unknown_key` and every flag file was unreadable. A
  browser that supports ML-DSA-65 checks the post-quantum signature as well as ES256, with no later
  release needed. Pages that pass their own `publicKeys` are not affected.

  An ML-DSA-65 key is 1,952 bytes that don't compress, so the script tag grows by about 7 kB and its
  size limit moves from 25 kB to 33 kB. In the npm build the keys are in the part that loads when a
  bundle arrives, so what every page with a journey loads is unchanged.

### Patch Changes

- [#125](https://github.com/stephook/stephook-js/pull/125) [`931dcf3`](https://github.com/stephook/stephook-js/commit/931dcf38a398a011e74630d0b7654ab46d0ee473) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `brief()` answers `404` for every brief of a site that is stopped as a whole. It already did for a brief whose journeys are each stopped or switched off.
- Updated dependencies [[`711c820`](https://github.com/stephook/stephook-js/commit/711c820262a73f21e284dd849e5200d2aa3fdfef)]:
  - @stephook/protocol@0.5.0

## 0.4.0

### Minor Changes

- [#91](https://github.com/stephook/stephook-js/pull/91) [`3e70a6a`](https://github.com/stephook/stephook-js/commit/3e70a6a415420c6617faa1828ba77d3c64882fd3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Every event says who the SDK takes the visitor to be: `agent` is `signed`, `declared`, `likely_agent` or `human`, with `agentName` when an agent names itself in its user agent. `run_ended` lists the signals behind it in `agentSignals`. The SDK reads only signals the browser gives anyway (automation flags, the user agent, a call to a journey's tool, and how input arrives), sets no trap and keeps no typed value. It is an estimate: only `webmcp` runs are an exact count of agents. The code that tells loads as its own chunk.

- [#94](https://github.com/stephook/stephook-js/pull/94) [`185a9a5`](https://github.com/stephook/stephook-js/commit/185a9a559ee32b095599e0eed35a1626cf349acb) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Targeting by agent. A journey's settings may carry `targeting`, an ordered list of rules that match a visitor's class (and, for `signed` and `declared`, an agent's name) and say whether agents' ways in offer the journey, and `variants`, other descriptions of its tool for a rule to give. Kill switches come first, then the first matching rule, then the journey's own settings. A rule never changes the tool's name, a step or a confirmation, and the observer records runs whatever a rule says. Events about a journey carry the `rule` that matched and its `variant`. The SDK waits to offer tools until it knows who the visitor is, and applies the rules again when that changes.

- [#87](https://github.com/stephook/stephook-js/pull/87) [`75e24cb`](https://github.com/stephook/stephook-js/commit/75e24cbbcc2fe74afe76c3ce42549e3080f4ebd6) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `@stephook/sdk/dev` adds the development overlay: on a page on this machine it lists the registered journeys and the briefs that name them, flags markers the page lacks, outlines markers in its own layer, follows each run, runs a journey through `perform` on the `test` channel up to the site's own confirmation, and copies a prompt, a link or a brief for a coding agent. Nothing else in the SDK imports it.

- [#102](https://github.com/stephook/stephook-js/pull/102) [`1bd0ffd`](https://github.com/stephook/stephook-js/commit/1bd0ffde7e14b7260fa7ec2dcbc4728d984e0d6b) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Security fixes from the December review. A link now presses only links to another page of the site (an `<a href>` on the page's origin, outside a form); at any other button, such as Review, Next or Search, the link stops as it does at a confirmation and the user presses it, so a link from another site can't press the site's buttons. `openJourneyLink` reports that button as `stoppedAt`. Settings and journeys can no longer make a `passkey` or `out-of-band` confirmation optional: validation refuses it and the SDK ignores it. A response goal's `report` sends only single values (text cut to 128 characters), at most 8, and only from the site's own hosts. Validation warns when a `pay.` or `account` journey offered by link has only an `ask` confirmation. A link never fills a field whose name or id says it takes a card number, CVV, IBAN or sort code. Link values kept for a later page are dropped after 10 minutes. A schema `pattern` is tried only on values up to 1,024 characters. `brief()` treats an answer over 64 KB as no answer. The SDK checks that a bundle's `allowedHosts` is a list.

- [#83](https://github.com/stephook/stephook-js/pull/83) [`8858d1b`](https://github.com/stephook/stephook-js/commit/8858d1b5e8f160e908cbe64ceca9885297f15fce) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Test a draft locally and in CI with no change to your app.

  - With a site key, the SDK on a page on your own machine first asks `http://127.0.0.1:4319/bundle.json`,
    where `stephook dev` serves the pulled file. If it answers, that bundle runs unsigned and StepHook
    is asked for nothing; if not, the site's signed bundle loads as usual. Other hosts never ask there.
  - `serveLocalBundle(page)` in `@stephook/sdk/testing` serves the pulled file at that address in a
    Playwright test, so a CI run against the app on `localhost` runs drafts with no dev server.
  - `stephook pull --drafts` writes the draft with every journey switched on.

- [#105](https://github.com/stephook/stephook-js/pull/105) [`fd41903`](https://github.com/stephook/stephook-js/commit/fd419037f4ffb347251bc407b06c674e3432022b) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A local bundle can name an `ingest` address on the same machine, such as `http://127.0.0.1:3031/v1/events`.
  A page with a site key then sends its events there, as a published page sends them to StepHook, so a
  test can cover the whole way from the page to event ingest. Any other address in a local bundle is
  ignored, as before: nobody signed it.

- [#117](https://github.com/stephook/stephook-js/pull/117) [`4087c13`](https://github.com/stephook/stephook-js/commit/4087c13cfb982c6a103a11cca432e18ff8b4fa88) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Every event carries `pageVisitId`: a random id the SDK makes once for each load of a page, the same on every event from that load. It says which events came from one visit to a page, so that a journey started again on the same page can be told from a second visit. It is not stored in the browser, so the next page load has another, and it says nothing about the person. The field is optional in the format, so events from older SDKs stay valid.

- [#111](https://github.com/stephook/stephook-js/pull/111) [`575f552`](https://github.com/stephook/stephook-js/commit/575f552e91b79e94a5125418ebc8cd4863b5b4fc) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `brief()` from `@stephook/sdk/server` now serves only what StepHook signed (from the December security review). It fetches the site's signed bundle in place of a brief's text, checks its signatures, site key, the time it is signed for and its version as a page does, and writes the brief from it with `renderBrief`. A bundle that fails a check is ignored, and the last good one is used until its time is over. Links go to the host the request came to when the site lists it, and to the site's first host otherwise. It needs a runtime with Web Crypto. An `endpoint` on your own machine, as `stephook dev` has, still serves a brief's text unsigned; any other endpoint must serve a signed bundle. New option `publicKeys`, for tests.

- [#110](https://github.com/stephook/stephook-js/pull/110) [`9fe8a43`](https://github.com/stephook/stephook-js/commit/9fe8a43e6a6e1c346daf27be0480071a9c5a0cd9) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Two fixes from the December security review, so that whoever can change what StepHook's CDN serves can't undo a stop. A signed bundle now carries `expiresAt`, the time it is signed until: the SDK uses no signed bundle past that time or without one, fetched or saved, and a page left open past it runs no journey until a new bundle arrives. An expired bundle is reported as `rollback`. A local bundle needs no `expiresAt`. StepHook's global flag, `flags.json`, is now signed as a bundle is, with keys of its own, and has a `version` that only goes up: the SDK ignores a flag file nobody signed and one older than the last it saw, and keeps the answer it had.

- [#112](https://github.com/stephook/stephook-js/pull/112) [`4834d01`](https://github.com/stephook/stephook-js/commit/4834d013b2a94fe5c41271fb713e7961a7f3589d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `@stephook/sdk/sign` now also exports `verifyBundle` and `verifyFlags`, the checks a page runs on a signed bundle and on the global flag, so whoever signs can test that a page accepts what they write. An ES256 signature is the 64 bytes `r || s`; the same signature in DER, as AWS KMS returns it, is rejected as `bad_signature`.

### Patch Changes

- [#104](https://github.com/stephook/stephook-js/pull/104) [`7556042`](https://github.com/stephook/stephook-js/commit/7556042a73e916d11f9993358fdfcbaaa834d51f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Fixes from the developer path review:

  - `stephook link` treats one site with production and staging as one site: it links production
    without a prompt, asks "Which environment?" in a terminal, and lists each `name environment key`
    when it can't ask.
  - `stephook doctor` warns about a placeholder site key such as `YOUR_SITE_KEY`, or a key other
    than the linked one, in your source; says "Nothing is broken; N things still to set up"; and is
    listed under "Set up".
  - `stephook init` prints the exact script tag and SRI hash for the SDK release it knows, says the
    config is for the CLI only, and says a site with no server can leave briefs for later.
  - `stephook dev` no longer tells you to change your code on the default port.
  - The SDK warns on the console when the site key is not one, such as a placeholder.
  - The dev overlay shows the journeys as soon as the bundle loads, and calls a link "link".
  - `runJourney` and `openJourneyLink` find an SDK the page imported from npm: no
    `window.stephook` line in your app.
  - The script tag reads `data-debug` and `data-bundle-url`.
  - In debug mode, a link that does nothing says why on the console.
  - MCP `pull_drafts` returns the file and its counts; `save_draft` no longer gives `"step":
"undefined"`.
  - A brief shows a field's pattern in a code span with its backslashes as written.
  - Messages say "offered by link" instead of "exposed to url", and a bundle's missing field is
    "Missing "field"." as for a journey.

- [#95](https://github.com/stephook/stephook-js/pull/95) [`ce27496`](https://github.com/stephook/stephook-js/commit/ce27496c41d65e0e2a6c5c4b4133955042176848) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `openJourneyLink` in `@stephook/sdk/testing` now looks only at the linked journey's events. A run of another journey that ends while the link opens, such as one the person finished just before, no longer fails the check.

- [#107](https://github.com/stephook/stephook-js/pull/107) [`520e65f`](https://github.com/stephook/stephook-js/commit/520e65fdf3d168c28b1b698cb81b253fd46acb7c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A confirmation answered as soon as it opens is now counted. When a click opened a dialog and the
  dialog was answered and closed within about 50 ms, the run stayed at the click until it timed out.

- [#107](https://github.com/stephook/stephook-js/pull/107) [`520e65f`](https://github.com/stephook/stephook-js/commit/520e65fdf3d168c28b1b698cb81b253fd46acb7c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Events are sent as a run ends and at most five seconds after they happen, not only when a batch fills
  or the page is left. On a site with a service worker that answers only some requests, such as most
  caching workers, Chromium drops a request made as the visitor leaves, and the visit's events were lost.
- Updated dependencies [[`3e70a6a`](https://github.com/stephook/stephook-js/commit/3e70a6a415420c6617faa1828ba77d3c64882fd3), [`185a9a5`](https://github.com/stephook/stephook-js/commit/185a9a559ee32b095599e0eed35a1626cf349acb), [`7556042`](https://github.com/stephook/stephook-js/commit/7556042a73e916d11f9993358fdfcbaaa834d51f), [`1bd0ffd`](https://github.com/stephook/stephook-js/commit/1bd0ffde7e14b7260fa7ec2dcbc4728d984e0d6b), [`8c5f5c6`](https://github.com/stephook/stephook-js/commit/8c5f5c6f036a403a03191ffa068ce3fc6098c7f7), [`4087c13`](https://github.com/stephook/stephook-js/commit/4087c13cfb982c6a103a11cca432e18ff8b4fa88), [`9fe8a43`](https://github.com/stephook/stephook-js/commit/9fe8a43e6a6e1c346daf27be0480071a9c5a0cd9)]:
  - @stephook/protocol@0.4.0

## 0.3.0

### Minor Changes

- [#73](https://github.com/stephook/stephook-js/pull/73) [`be0ee28`](https://github.com/stephook/stephook-js/commit/be0ee282ada400abbdaca3f89d3f12a746c1a8f7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Catalogs: an argument can take the public id of one of the site's items.

  - A `choose` step can name a catalog with `from`. The argument is then an item's public id, and the
    option picked is the one whose `data-stephook-value` is that id. Neither the words an option shows
    nor its form value are matched. A compiled `choose` state keeps `from`.
  - `validateBundle` rejects a `from` that names no catalog of the bundle.
  - A link with an id no option has picks nothing. It waits at that step for the user, and a
    `partial_fill` event lists the argument under `invalid`.
  - A brief says, for each such argument, which page lists the items and that each item's id is in
    `data-stephook-value`. `renderBrief` takes the site's `catalogs`, and `checkBrief` has a new rule,
    `unknown_catalog`.

- [#82](https://github.com/stephook/stephook-js/pull/82) [`f148e50`](https://github.com/stephook/stephook-js/commit/f148e50cfb9cac27a0861e5271f012d8131e573d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Confirmation levels are checked, and an out-of-band confirm waits for its approval.

  - A `confirm` with `level: 'out-of-band'` can name `approved`: the marker of the element the site
    shows once the user has approved elsewhere. The runtime approves the step when it appears;
    pressing the control only asks for approval. A step that never gets it ends `abandoned` (stale)
    after its `maxGap`. `approved` on any other level is an error, and an out-of-band confirm without
    one is a warning.
  - `runJourney` in `@stephook/sdk/testing` checks each confirmation it answers and lists the results
    in `run.confirmations`: a `passkey` step must ask for a passkey with user verification (checked in
    Chromium with a virtual authenticator), and an `out-of-band` step needs its `approved` marker.
    `expectJourney(run).toGuardConfirmations()` fails on what it found.
  - `stephook check` looks for the `approved` marker in the source like every other marker.

- [#79](https://github.com/stephook/stephook-js/pull/79) [`a33b4cd`](https://github.com/stephook/stephook-js/commit/a33b4cdbe3774c274bd6ce5176acaaf72f244f76) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The runtime checks where it runs, and StepHook can stop every journey at once.

  - With a site key, journeys run only on a host the signed bundle lists in `allowedHosts`. On any
    other host the SDK observes nothing, offers no tool, follows no link and sends no events, and says
    so once in the console. Your own machine (`localhost` and loopback addresses) is always allowed.
  - The SDK reads StepHook's global flag, `flags.json` beside the bundle, with a one-second limit.
    When it says `killed`, no journey runs on the page. When it can't be read, the last answer this
    browser saw stands; with none, journeys run. The page never waits for it.
  - `@stephook/protocol` exports the `Flags` type for that file.

- [#75](https://github.com/stephook/stephook-js/pull/75) [`92a0ad3`](https://github.com/stephook/stephook-js/commit/92a0ad385b55cfce44aef6be5fd5d166d4379117) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The `partial_fill`, `link_performed` and `tool_call` events carry the optional `runId` of the run they were part of, so a link or a tool call can be joined to its run. The result of `perform` has the same `runId`. An agent is not sent it.

- [#71](https://github.com/stephook/stephook-js/pull/71) [`5472232`](https://github.com/stephook/stephook-js/commit/547223249f5905e89d35b9d8480223f6abc2ce1e) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `@stephook/sdk/server` has its first helper: `brief(request, { siteKey, prefix, ttlSeconds, endpoint })`
  serves a site's briefs from one route on its own domain.

  - It takes a standard `Request` and returns a standard `Response`, and uses nothing else, so the
    same function runs in Next.js, Astro, SvelteKit, Remix, Hono, a worker, Deno, Bun and Node.
  - A brief is fetched from StepHook, kept in memory for a minute, and asked for again with its
    `ETag`. If StepHook can't be reached, the last good copy is served.
  - It answers `text/plain; charset=utf-8` with `nosniff`, `404` for an unknown or switched-off brief,
    `405` for a method other than `GET` and `HEAD`, and `502` when there is no copy to serve.
  - The placeholder export `entry` is gone.

### Patch Changes

- [#76](https://github.com/stephook/stephook-js/pull/76) [`11c1371`](https://github.com/stephook/stephook-js/commit/11c13714af85af45fc6fb3d3a631aafd3f604ed0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The READMEs now tell one story: mark your elements, start the SDK with a site key, and the product
  team builds journeys in StepHook, reached by link. No journey is written in your repository.
- Updated dependencies [[`fff57b0`](https://github.com/stephook/stephook-js/commit/fff57b084df2efdee0fb5c03226a29c3d229aac8), [`1230d73`](https://github.com/stephook/stephook-js/commit/1230d7359079e4bd08c077c2a804bc0ebf3e09f3), [`be0ee28`](https://github.com/stephook/stephook-js/commit/be0ee282ada400abbdaca3f89d3f12a746c1a8f7), [`f148e50`](https://github.com/stephook/stephook-js/commit/f148e50cfb9cac27a0861e5271f012d8131e573d), [`a33b4cd`](https://github.com/stephook/stephook-js/commit/a33b4cdbe3774c274bd6ce5176acaaf72f244f76), [`11c1371`](https://github.com/stephook/stephook-js/commit/11c13714af85af45fc6fb3d3a631aafd3f604ed0), [`92a0ad3`](https://github.com/stephook/stephook-js/commit/92a0ad385b55cfce44aef6be5fd5d166d4379117)]:
  - @stephook/protocol@0.3.0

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

- [#65](https://github.com/stephook/stephook-js/pull/65) [`0167848`](https://github.com/stephook/stephook-js/commit/016784873beb8e55b9abd05fef72e08bde0cd550) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `@stephook/sdk/testing` gains `provideJourneys(page, journeys)`: it hands a page's SDK fixture
  journeys from a test, so an app can hold no journey code of its own. Journeys are registered when
  `window.stephook` is set, on every page load, and on a page that is already open.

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
