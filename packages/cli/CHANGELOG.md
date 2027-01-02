# @stephook/cli

## 0.13.0

### Minor Changes

- [#212](https://github.com/stephook/stephook-js/pull/212) [`3f6f056`](https://github.com/stephook/stephook-js/commit/3f6f056c5aa92e81e6571c3bb5a161d4d126838d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook drafts new` makes a journey by asking you questions, starting from what is marked on your page, and `stephook drafts edit` changes one the same way. At a terminal, `stephook try` asks for the values to try it with, and offers to change the step that stopped it. `stephook look --json` also gives what the page calls each element.

### Patch Changes

- [#213](https://github.com/stephook/stephook-js/pull/213) [`832b897`](https://github.com/stephook/stephook-js/commit/832b897eed19f110a3a6da9fcc9e336605c234ac) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.14.1.

## 0.12.0

### Minor Changes

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` stops before it changes anything when your repository has uncommitted changes, or when there is no git repository. `--allow-dirty` goes on anyway. The setup guide tells a coding agent to ask you to commit first.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook login` and the MCP server's `login` wait for a new account to accept StepHook's terms, on the page that follows the approval, and then add the first site. Someone who isn't an admin gets the address to send to one.

### Patch Changes

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide has your agent ask before it writes a CI test that presses a confirmation, which would book or pay on every run without a test backend.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook doctor` warns when your source gives `stephook.init` an option it does not have.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide has your agent add the dev overlay where it starts the SDK, in development only.

- [#208](https://github.com/stephook/stephook-js/pull/208) [`2abf906`](https://github.com/stephook/stephook-js/commit/2abf906d75e56f30f2466adb6463641038cf9a53) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.14.0.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook link` and `stephook doctor` warn when your page calls `stephook.init` without a site key, which would leave it with no journeys once they are published. The setup guide tells a coding agent to pass the key from the start.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook login` run by a coding agent, or in a script, prints the address with the code already in it, so nobody has to type the code. It still prints the code, to compare with the page.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - A page with a site key no longer runs the journeys of another project whose `stephook dev` is running. It loads its own site's published journeys, and the dev overlay and the console name the project. `stephook dev` says which project it serves.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The dev overlay says whether the draft or the release you pulled is still the newest in StepHook. `stephook dev` asks StepHook with your sign-in, at most once a minute and only while the overlay is open. It never pulls by itself, and signed out or offline it says nothing.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The dev overlay says where the page's journeys come from: a local draft, the draft or the release you pulled, with the site's name and the time, or what StepHook serves now. `stephook dev` tells it, so update both.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide ends with how to go on: when no site is linked, the agent says how to create a free account and upload the drafts. A command that needs a sign-in says that you can create an account with `npx stephook login`.

- [#211](https://github.com/stephook/stephook-js/pull/211) [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The example journey in `stephook context` has a step that takes its value from a variable of the page, and a draft with the variable in the wrong place is told where it goes.

## 0.11.2

### Patch Changes

- [#206](https://github.com/stephook/stephook-js/pull/206) [`9ea9034`](https://github.com/stephook/stephook-js/commit/9ea9034176de70231bcb200f6bd92039039e0d8f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The first version on npm with the changes listed under the versions below it that were not published.

## 0.11.1

Not published on npm. Its changes are in 0.11.2.

### Patch Changes

- [#201](https://github.com/stephook/stephook-js/pull/201) [`a1c6248`](https://github.com/stephook/stephook-js/commit/a1c624844e934052dcfaa5821ecf70af8d32458a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook check` and `stephook try` find a marker where code picks between two, such as `dataset.stephook = isTyre ? 'tyre-size' : 'mileage'`. `stephook try` now also follows `draft-marker-missing: 'off'`, as its message says.

## 0.11.0

Not published on npm. Its changes are in 0.11.2.

### Minor Changes

- [#196](https://github.com/stephook/stephook-js/pull/196) [`d095be0`](https://github.com/stephook/stephook-js/commit/d095be045b7fac81f3287925a0f7021688225b7f) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook register` and `stephook check` find the variables your code gives `stephook.init`, as in `variables: { phone: … }`. They no longer look for `stephook.setVariable`, which SDK 0.13.0 removes. What coding agents are told says the same, and warns against returning a value kept in browser storage.

### Patch Changes

- [#192](https://github.com/stephook/stephook-js/pull/192) [`74c9122`](https://github.com/stephook/stephook-js/commit/74c912200f435773efaa6f7d14ab74397fa7b570) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.12.0, the first with `stephook.tools()` for the site's own chatbot.

## 0.10.0

### Minor Changes

- [#190](https://github.com/stephook/stephook-js/pull/190) [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Links to journeys, briefs and catalogs are gone. A journey is a tool: your own chatbot gets it from `stephook.tools()`, and agents in the browser get it over WebMCP where your product team turns that on.

  - **Format:** `expose` takes `webmcp` only, a `choose` step has no `from`, and settings have no `links`. `renderBrief`, `checkBrief` and the brief and catalog schemas are removed. The SDK ignores all of these in a bundle made before.
  - **SDK:** `@stephook/sdk/server` and `openJourneyLink` are removed. A `choose` step still matches an option by its `data-stephook-id`. A page with `#sh.journey=…` in its address opens as any other page.
  - **One way to run a journey:** `stephook.journey(id).perform()` is removed. Use the tools of `stephook.tools()` in your own code, and `runJourney` from `@stephook/sdk/testing` in tests.
  - **CLI:** `stephook brief`, `dev --host`, `drafts --kind`, the `llms_txt` tool and the `link-` and `llms-` checks are removed. A new check, `secret-field`, fails a journey that takes a password, payment detail or one-time code.

  To upgrade, remove the route that serves your briefs and `briefPrefix` from `stephook.config.ts`.

### Patch Changes

- [#190](https://github.com/stephook/stephook-js/pull/190) [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `runJourney` and `stephook try` say when the page loaded again while a journey ran, for example because a dev server reloaded it. Before, they failed with "Cannot read properties of undefined".

## 0.9.0

### Minor Changes

- [#184](https://github.com/stephook/stephook-js/pull/184) [`f2ab9b6`](https://github.com/stephook/stephook-js/commit/f2ab9b6cc51f865742918a0a5a16ee6b1feedf6c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The old attribute names, `data-stephook-key` and `data-stephook-value`, no longer work. Use `data-stephook` and `data-stephook-id`, which `@stephook/sdk` has read since 0.9.0. What they hold stays the same. The check `marker-old-name` is gone.

### Patch Changes

- [#182](https://github.com/stephook/stephook-js/pull/182) [`55d9b4c`](https://github.com/stephook/stephook-js/commit/55d9b4cbae5b16bfb60bbb15e3d2ccdc880ad68c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide, now version 5, shows how to mark the end of a task without adding a message that visitors see, and asks for one key per question. `stephook try` and `stephook look` suggest restarting the app when the SDK was only just added.

- [#182](https://github.com/stephook/stephook-js/pull/182) [`55d9b4c`](https://github.com/stephook/stephook-js/commit/55d9b4cbae5b16bfb60bbb15e3d2ccdc880ad68c) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook try` and `stephook look` say when a coding agent's sandbox stopped the browser, and how to run the command outside it. Before, they said that the browser had been closed. When nothing answers on 127.0.0.1, they suggest localhost.

## 0.8.0

### Minor Changes

- [#178](https://github.com/stephook/stephook-js/pull/178) [`eaef01b`](https://github.com/stephook/stephook-js/commit/eaef01bc75d41c466fb4fb3e9b5d099df1d98f05) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Agents and developers can see the live page.

  - `stephook look [address]` lists every `data-stephook` on a page of your running app: the element, whether a visitor could use it now, which kinds of step fit it and what it offers to choose from. It also says which journeys can start there. The local MCP server has it as the tool `look`.
  - When a step of `stephook try` fails, the answer says whether its element was missing, hidden, disabled or covered, and lists what was marked on the page at that moment.
  - `stephook try --all` runs every journey, side by side.
  - `stephook guide` has the agent look at the page before it writes a journey.

- [#176](https://github.com/stephook/stephook-js/pull/176) [`13f9c68`](https://github.com/stephook/stephook-js/commit/13f9c682ac2eaeb889b8a8cb54d5068ffac09aa8) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide, messages and samples use the new marker attributes, `data-stephook` and `data-stephook-id`, which need `@stephook/sdk` 0.9.0 or later. A new check, `marker-old-name`, warns about each file that still has `data-stephook-key` or `data-stephook-value`. Those still work, but a later release will stop reading them. See [the old names](https://docs.stephook.com/sdk/markers/#the-old-names).

### Patch Changes

- [#176](https://github.com/stephook/stephook-js/pull/176) [`13f9c68`](https://github.com/stephook/stephook-js/commit/13f9c682ac2eaeb889b8a8cb54d5068ffac09aa8) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Fixes from watching coding agents set StepHook up alone.

  - `stephook try` says when the element that marks the end of a journey already shows before it starts, instead of waiting 30 seconds and naming no cause.
  - `stephook try` uses the examples of steps inside a branch, and asks for a value by name when there is none.
  - `stephook guide` says what to do when one line on the page shows both errors and success, and when an older `stephook` is installed on the machine.
  - `stephook try` says when the project's SDK is too old to read `data-stephook`.
  - `stephook init` prints the script tag for SDK 0.9.0.

## 0.7.0

### Minor Changes

- [#175](https://github.com/stephook/stephook-js/pull/175) [`70b6493`](https://github.com/stephook/stephook-js/commit/70b6493833eb253175f68f75446303ebd7c010d2) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `register`, `check` and `try` find the new marker attributes, `data-stephook` and `data-stephook-id`, as well as `data-stephook-key` and `data-stephook-value`. A file that sets markers only through `dataset` is searched too: it was skipped before.

### Patch Changes

- [#172](https://github.com/stephook/stephook-js/pull/172) [`5b3e649`](https://github.com/stephook/stephook-js/commit/5b3e649563c9b4eee4d21feeb2f9545a07b790b3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.8.0, the first that runs local drafts with no site key.

## 0.6.0

### Minor Changes

- [#171](https://github.com/stephook/stephook-js/pull/171) [`7f8267e`](https://github.com/stephook/stephook-js/commit/7f8267ed00e603a5456a0d0d49f3675ca56ebb74) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Try StepHook with no account.

  - `stephook drafts` saves, reads and removes draft journeys and catalogs. With no site linked they are kept on your machine, in your home folder, never in your repository.
  - `stephook try` runs a journey on your page on localhost, and says which step stopped it and what to do next.
  - `stephook guide` and `stephook context` give a coding agent the steps, the journey format and the marker rules.
  - `stephook link` uploads your drafts and your marker keys to the site, switched off, and stops before it changes anything if the site has something else under the same id.
  - `stephook sites` lists your sites or adds one.
  - Every command that a coding agent uses takes `--json`.
  - Every tool of `stephook mcp` now runs one command and gives the same answer. New tools: `try`, `drafts` and `read_draft`.
  - `stephook pull` keeps its copy in your home folder instead of `.stephook/bundle.json`. An old copy is still read. `--out <file>` writes it somewhere else.

### Patch Changes

- [#168](https://github.com/stephook/stephook-js/pull/168) [`cda3f90`](https://github.com/stephook/stephook-js/commit/cda3f901595eec3f97ce2e1af5ad9707b29a557a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook doctor --url` now reads the site's `Content-Security-Policy` and warns when `connect-src` (or `default-src`, when there is no `connect-src`) leaves out `https://cdn.stephook.com` or `https://e.stephook.com`, naming what is missing and what that stops.

- [#168](https://github.com/stephook/stephook-js/pull/168) [`0c8b7ef`](https://github.com/stephook/stephook-js/commit/0c8b7ef6344dd3b9893b28023adc9eb9f837d32a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook doctor --json` prints the checks as a JSON array of `{ "status", "message" }` objects, for scripts and issue reports.

- [#168](https://github.com/stephook/stephook-js/pull/168) [`13b6dec`](https://github.com/stephook/stephook-js/commit/13b6decb16b534ff61993b23aa8477cd68abf3b4) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` recognises React Router 7 projects by `@react-router/dev` and prints its brief route, `app/routes/steps.$slug.ts`.

- [#169](https://github.com/stephook/stephook-js/pull/169) [`fd4fd62`](https://github.com/stephook/stephook-js/commit/fd4fd6250de14856afc05c8016085f9ee8888b96) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.7.1.

## 0.5.1

### Patch Changes

- [#167](https://github.com/stephook/stephook-js/pull/167) [`9fcd8ba`](https://github.com/stephook/stephook-js/commit/9fcd8ba80d8108f3af1c65c3a9e6dfdc906d588d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Fixes in the command line:

  - A command whose output is piped into a reader that stops early, such as `stephook --help | head -1`, no longer ends with a stack trace.
  - `stephook dev` no longer stops at a request such as `//`, and says why when it can't listen on a port.
  - `stephook link` no longer writes the site key into a commented-out `siteKey` in your config.
  - `stephook doctor --url` reads `*` and `$` in robots.txt rules as crawlers do, and `stephook doctor` says when Node is older than 22.18.
  - A connection that drops while StepHook answers is reported as such, and a command named like a built-in, such as `constructor`, is an unknown command.

- [#165](https://github.com/stephook/stephook-js/pull/165) [`1dd5dea`](https://github.com/stephook/stephook-js/commit/1dd5deab166f69d670625a1e65213966fa381c72) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook doctor` no longer searches every file under the folder it runs in when that folder is not a project, which could take very long in a home folder and looked like a hang. With no config file and no git repository it says so instead. It prints each line as soon as it is known, and warns when it could not check your source for site keys.

## 0.5.0

### Minor Changes

- [#161](https://github.com/stephook/stephook-js/pull/161) [`70e10e3`](https://github.com/stephook/stephook-js/commit/70e10e3fe906afdb847996659c9b336d87ee51b9) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The CLI is now the package `@stephook/cli`, next to `@stephook/sdk` and `@stephook/protocol`. Before this version it was published as `stephook`.

  You don't have to change anything. The command is still `stephook`, and the `stephook` package stays: it runs `@stephook/cli` at the same version, so `npx stephook` and an installed `stephook` work as before.

### Patch Changes

- [#162](https://github.com/stephook/stephook-js/pull/162) [`cb6b7ef`](https://github.com/stephook/stephook-js/commit/cb6b7ef6c0800d6f8f0121f57a99eb80720688d4) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.7.0.

## 0.4.0

### Minor Changes

- [#158](https://github.com/stephook/stephook-js/pull/158) [`a460f9d`](https://github.com/stephook/stephook-js/commit/a460f9d44fe9901486d1f3a0a906af11e680b6a3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Variables: a journey can fill in what the page already knows, such as the signed-in customer's phone number.

  - Your code sets one with `stephook.setVariable('phone', user.phone)`, and forgets them all with `stephook.clearVariables()`. The value goes into the field. It is never stored, never in an event and never in an answer to an agent.
  - A `fill` or `choose` step takes it with `variable: 'phone'`. The step is then not an argument, and a link's value for it is left out. With `override: true` a link or an agent may give another value.
  - A new event, `variable`, says whether a step used its variable, and never the value.
  - `stephook register` reports the names of the variables your code sets. `stephook check` fails when a live journey uses one your code doesn't set.
  - An SDK or a CLI from before this release doesn't know the field: update them before a journey uses a variable.
  - A run kept for the next page no longer holds the site's own message about a value it refused.

### Patch Changes

- [#156](https://github.com/stephook/stephook-js/pull/156) [`bc78ea5`](https://github.com/stephook/stephook-js/commit/bc78ea5a4e09be9114ce9bd60a968c38f4ba2917) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.6.1.

## 0.3.2

### Patch Changes

- [#145](https://github.com/stephook/stephook-js/pull/145) [`b0ed9ce`](https://github.com/stephook/stephook-js/commit/b0ed9ce182bc3af53c93e39b566614f77ff8e920) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The command reference says that `stephook doctor` makes no request to StepHook, only to your site with `--url`.

- [#141](https://github.com/stephook/stephook-js/pull/141) [`4d7ea2b`](https://github.com/stephook/stephook-js/commit/4d7ea2b86e358d7b55738b7a14e2f9772d05a195) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` prints the script tag for SDK 0.6.0.

## 0.3.1

### Patch Changes

- [#127](https://github.com/stephook/stephook-js/pull/127) [`0d2143f`](https://github.com/stephook/stephook-js/commit/0d2143feb98bd0b1775df25ec51424944cd31bb7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook logout` cancels the token on StepHook before it removes it from the machine. If StepHook does not confirm, it says so and exits with 1.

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

## 0.3.0

### Minor Changes

- [#96](https://github.com/stephook/stephook-js/pull/96) [`36f6aa5`](https://github.com/stephook/stephook-js/commit/36f6aa5d4c77036193af40e0b34c507ba5586285) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The CLI looks and reads better at a terminal. Its questions now come from @clack/prompts, bundled
  into the CLI, so `npx stephook` still installs one package. Questions are menus you pick from with the arrow keys
  (`link`, and `stephook` with no command), yes-or-no takes one key, and text questions show their
  default. Output has colour, ✔ ▲ ✖ marks, spinners while it waits, and `CREATE` and `UPDATE` lines for
  the files it writes. `--help` groups the commands, a command's `--help` lists its flags, and a typo
  gets a "did you mean". `check` puts errors first and wraps to the terminal. `login` takes `--name`
  and `--host` for the first site, so it needs no question in a script.

  Nothing changes off a terminal: no question in CI, in a pipe or with `TERM=dumb`, no colour with
  `NO_COLOR` or in a pipe, and spinners only on stderr.

- [#101](https://github.com/stephook/stephook-js/pull/101) [`08c40f8`](https://github.com/stephook/stephook-js/commit/08c40f88af64e471cbb15c5692f6f9dd78655685) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Add `stephook telemetry` (`status`, `enable`, `disable`) and the opt-out anonymous usage telemetry
  behind it: a one-time notice, `STEPHOOK_TELEMETRY_DISABLED` and `DO_NOT_TRACK`, off in CI. This
  release sends nothing yet: no telemetry destination is set.

- [#113](https://github.com/stephook/stephook-js/pull/113) [`37ed180`](https://github.com/stephook/stephook-js/commit/37ed1804d5f2d723087906ad327b2d40f83c7faf) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook mcp` now offers the guided setup: one text that takes a coding agent, with its developer, from sign-in to markers in the source, journeys saved as drafts, Playwright tests and a CI job. It is the MCP prompt `setup`, and the same text from the new tool `setup_guide` for agents that don't show prompts. It publishes nothing: a person reviews each draft, switches it on and publishes it.

- [#92](https://github.com/stephook/stephook-js/pull/92) [`9af9c5a`](https://github.com/stephook/stephook-js/commit/9af9c5a893b1911abf9309f20c71ea65087bf3ce) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Keep your site's `llms.txt` in step with your briefs.

  - `stephook brief --llms` prints one line per brief the site serves: its title, its address on your
    site and its summary, ready to add to `llms.txt` by hand.
  - The MCP server has a read-only `llms_txt` tool. Ask your coding agent to "update my llms.txt for
    StepHook": it gets the lines and how each `llms.txt` in the project differs from them, and is told
    to change only those lines.
  - `stephook check` warns when `llms.txt` is missing a brief, has an out-of-date line or links to a
    brief the site no longer serves (`llms-missing`, `llms-outdated`, `llms-gone`), and fails when a
    journey link in it carries a password, card number or one-time code (`llms-secret-argument`).

- [#83](https://github.com/stephook/stephook-js/pull/83) [`8858d1b`](https://github.com/stephook/stephook-js/commit/8858d1b5e8f160e908cbe64ceca9885297f15fce) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Test a draft locally and in CI with no change to your app.

  - With a site key, the SDK on a page on your own machine first asks `http://127.0.0.1:4319/bundle.json`,
    where `stephook dev` serves the pulled file. If it answers, that bundle runs unsigned and StepHook
    is asked for nothing; if not, the site's signed bundle loads as usual. Other hosts never ask there.
  - `serveLocalBundle(page)` in `@stephook/sdk/testing` serves the pulled file at that address in a
    Playwright test, so a CI run against the app on `localhost` runs drafts with no dev server.
  - `stephook pull --drafts` writes the draft with every journey switched on.

- [#85](https://github.com/stephook/stephook-js/pull/85) [`8c5f5c6`](https://github.com/stephook/stephook-js/commit/8c5f5c6f036a403a03191ffa068ce3fc6098c7f7) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook mcp` runs a local MCP server so a coding agent can set StepHook up with you: sign in, list and add sites, link one, read the journey format and the site's elements and journeys, register markers, save journeys and catalogs as drafts, pull the draft and check it. Each tool runs the CLI's own code, none publishes, and no tool result carries a token. `@stephook/protocol/validate` gains `validateCatalog`.

### Patch Changes

- [#103](https://github.com/stephook/stephook-js/pull/103) [`60b73a9`](https://github.com/stephook/stephook-js/commit/60b73a92c577497d19284f417ac6cce17e472265) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Security hardening from the December review. `stephook dev` answers only requests that name this machine (`localhost`, `127.0.0.1` or `[::1]`), so a page using DNS rebinding can't read the pulled bundle. The config search stops at the home folder and never runs a `stephook.config.ts` from a folder another user owns, such as `/tmp`. `stephook login` refuses a sign-in address on another origin than StepHook's, and opens addresses without a shell on Windows. Names and messages from StepHook are printed without control characters. On macOS the keychain is reached through `/usr/bin/security` by its full path.

- [#88](https://github.com/stephook/stephook-js/pull/88) [`2fa836c`](https://github.com/stephook/stephook-js/commit/2fa836cda3fa0d606f59f0d6f95490ead7d62f73) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook.config.ts` loads with no Node warning in a project whose `package.json` has no
  `"type"`. The CLI now tells Node the config is an ES module, so there is nothing to reparse.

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

- [#116](https://github.com/stephook/stephook-js/pull/116) [`c83f6d0`](https://github.com/stephook/stephook-js/commit/c83f6d001982be0090dda85bc7318179915e30da) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The setup guide for coding agents asks for a site token with scope `drafts` for the CI job. A `read`
  token now pulls only what is published, and `stephook pull --drafts` needs `drafts` or `publish`. A
  sign-in from `stephook login` lasts 30 days and can no longer do what only an admin does in the
  dashboard, apart from adding a site.

## 0.2.0

### Minor Changes

- [#72](https://github.com/stephook/stephook-js/pull/72) [`1230d73`](https://github.com/stephook/stephook-js/commit/1230d7359079e4bd08c077c2a804bc0ebf3e09f3) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Briefs in the CLI. `stephook brief [slug]` prints a brief as the site serves it, or lists the
  briefs. `stephook dev` also serves each brief at the site's brief prefix (`/steps`, or
  `briefPrefix` in `stephook.config.ts`), and takes `--host` to point a brief's links at a
  development server. `stephook doctor` warns when a journey starts under the brief prefix, and with
  `--url` checks that the site's robots.txt lets agents read briefs. `stephook init` prints the
  `brief()` route for Next.js, Astro, SvelteKit and Remix.

- [#77](https://github.com/stephook/stephook-js/pull/77) [`464e156`](https://github.com/stephook/stephook-js/commit/464e15624f20584b0e71d5af0d21bbb8e3a8f21d) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook dev` also answers at `/<site key>/briefs/<slug>`, where `brief()` from
  `@stephook/sdk/server` fetches a brief. Pass the dev server as `brief()`'s `endpoint` to try a
  site's own brief route against the pulled file.

### Patch Changes

- [#77](https://github.com/stephook/stephook-js/pull/77) [`f338872`](https://github.com/stephook/stephook-js/commit/f3388724040c772cc0fa3d9abc389521811937f2) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook.config.ts` loads in a package whose `package.json` says `"type": "commonjs"`. Node read
  the config as CommonJS there, so its `export default` failed. `stephook dev` also sends an `ETag`
  with each brief and answers `304` to a matching `If-None-Match`.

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

## 0.1.0

### Minor Changes

- [#67](https://github.com/stephook/stephook-js/pull/67) [`adce020`](https://github.com/stephook/stephook-js/commit/adce0202df9ee01acf6936a115bb2c48a233267a) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook check [--file <path>] [--format text|json|sarif|prompt]` checks the pulled file against
  the markers in the code, and fails when a live journey uses a `data-stephook-key` the code doesn't
  have. It also validates the file, and warns about markers only drafts use, markers nothing uses,
  `data-stephook-value` on form fields or holding what looks like personal data, and links: a journey
  offered by link that fills a secret field fails, and a click before the first confirm or hash
  routing with fragment links warns. Each check's level can be set under `checks` in
  `stephook.config.ts`. It makes no network request and writes no file.

  The marker search now also finds keys a script sets with `dataset.stephookKey = '…'` or
  `setAttribute('data-stephook-key', '…')`.

- [#67](https://github.com/stephook/stephook-js/pull/67) [`0ba93ca`](https://github.com/stephook/stephook-js/commit/0ba93cae78e737a31b46aaffe857d215a6d0bfb6) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook dev [--file <path>] [--port <number>]` serves the pulled file at
  `http://localhost:4319/bundle.json` for the SDK's `bundleUrl`, so a draft can be tried on a page on
  this machine before it is published. It listens on `127.0.0.1` only, lets only pages on this machine
  read the file, and reads the file again on each request.

- [#67](https://github.com/stephook/stephook-js/pull/67) [`547730b`](https://github.com/stephook/stephook-js/commit/547730b636602bd17f22297382aad13072f7c844) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook init` installs `@stephook/sdk` with the project's package manager, writes
  `stephook.config.ts` if there is none, and prints how to start the SDK for the framework it finds (or
  the script tag where there is no `package.json`). `stephook doctor` prints what is set up (Node, the
  SDK, the config and site key, sign-in, the pulled file, Playwright) with no network request and no
  token in its output.

- [#66](https://github.com/stephook/stephook-js/pull/66) [`ad1160b`](https://github.com/stephook/stephook-js/commit/ad1160b269ff6945d403d2f9e274079b9a8a9e95) Thanks [@spandrelsys](https://github.com/spandrelsys)! - `stephook register [--dry-run]` reports the repository's `data-stephook-key` markers to the linked
  site, so they appear on the dashboard's Elements page. A plain text search finds literal keys in any
  framework or template, respects `.gitignore` and skips dependencies and build output. It sends each
  key, whether it marks rows (an element with it also has `data-stephook-value`), and up to 20
  relative file paths: no file contents, marker values, absolute paths or repository address.
  `--dry-run` prints the keys and makes no request.

- [#64](https://github.com/stephook/stephook-js/pull/64) [`fcb6b8a`](https://github.com/stephook/stephook-js/commit/fcb6b8a351d275a1360dd5c2af5cd3728be3c002) Thanks [@spandrelsys](https://github.com/spandrelsys)! - The first release of the CLI, the unscoped `stephook` package.

  - `stephook login` signs in or up in the browser with a device code, and on a new account asks for
    the first site's name and host and prints its site key. The token is kept in the system keychain
    (macOS, and Linux with `secret-tool`) or in a file only the user can read, and is never printed.
  - `stephook link [site key] [--yes]` writes the site key into `stephook.config.ts`, after asking.
  - `stephook pull [--drafts]` writes the site's live content, or its draft, to
    `.stephook/bundle.json` and adds `.stephook/` to `.gitignore`.
  - `stephook whoami` and `stephook logout`.
  - `STEPHOOK_TOKEN` (a site token) wins over a saved sign-in, for CI.
