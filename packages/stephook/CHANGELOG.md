# stephook

## 0.13.0

### Patch Changes

- Updated dependencies [[`3f6f056`](https://github.com/stephook/stephook-js/commit/3f6f056c5aa92e81e6571c3bb5a161d4d126838d), [`832b897`](https://github.com/stephook/stephook-js/commit/832b897eed19f110a3a6da9fcc9e336605c234ac)]:
  - @stephook/cli@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [[`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`2abf906`](https://github.com/stephook/stephook-js/commit/2abf906d75e56f30f2466adb6463641038cf9a53), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0), [`ac02098`](https://github.com/stephook/stephook-js/commit/ac0209833c707c9c272bb1298dfabbecb7fc79c0)]:
  - @stephook/cli@0.12.0

## 0.11.2

### Patch Changes

- Updated dependencies [[`9ea9034`](https://github.com/stephook/stephook-js/commit/9ea9034176de70231bcb200f6bd92039039e0d8f)]:
  - @stephook/cli@0.11.2

## 0.11.1

Not published on npm. Its changes are in 0.11.2.

### Patch Changes

- Updated dependencies [[`a1c6248`](https://github.com/stephook/stephook-js/commit/a1c624844e934052dcfaa5821ecf70af8d32458a)]:
  - @stephook/cli@0.11.1

## 0.11.0

Not published on npm. Its changes are in 0.11.2.

### Patch Changes

- Updated dependencies [[`d095be0`](https://github.com/stephook/stephook-js/commit/d095be045b7fac81f3287925a0f7021688225b7f), [`74c9122`](https://github.com/stephook/stephook-js/commit/74c912200f435773efaa6f7d14ab74397fa7b570)]:
  - @stephook/cli@0.11.0

## 0.10.0

### Minor Changes

- [#190](https://github.com/stephook/stephook-js/pull/190) [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450) Thanks [@spandrelsys](https://github.com/spandrelsys)! - Links to journeys, briefs and catalogs are gone. A journey is a tool: your own chatbot gets it from `stephook.tools()`, and agents in the browser get it over WebMCP where your product team turns that on.

  - **Format:** `expose` takes `webmcp` only, a `choose` step has no `from`, and settings have no `links`. `renderBrief`, `checkBrief` and the brief and catalog schemas are removed. The SDK ignores all of these in a bundle made before.
  - **SDK:** `@stephook/sdk/server` and `openJourneyLink` are removed. A `choose` step still matches an option by its `data-stephook-id`. A page with `#sh.journey=…` in its address opens as any other page.
  - **One way to run a journey:** `stephook.journey(id).perform()` is removed. Use the tools of `stephook.tools()` in your own code, and `runJourney` from `@stephook/sdk/testing` in tests.
  - **CLI:** `stephook brief`, `dev --host`, `drafts --kind`, the `llms_txt` tool and the `link-` and `llms-` checks are removed. A new check, `secret-field`, fails a journey that takes a password, payment detail or one-time code.

  To upgrade, remove the route that serves your briefs and `briefPrefix` from `stephook.config.ts`.

### Patch Changes

- Updated dependencies [[`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450), [`7fa6bcb`](https://github.com/stephook/stephook-js/commit/7fa6bcbfc6c8545e93b1720d6cc091bde099d450)]:
  - @stephook/cli@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [[`55d9b4c`](https://github.com/stephook/stephook-js/commit/55d9b4cbae5b16bfb60bbb15e3d2ccdc880ad68c), [`f2ab9b6`](https://github.com/stephook/stephook-js/commit/f2ab9b6cc51f865742918a0a5a16ee6b1feedf6c), [`55d9b4c`](https://github.com/stephook/stephook-js/commit/55d9b4cbae5b16bfb60bbb15e3d2ccdc880ad68c)]:
  - @stephook/cli@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [[`13f9c68`](https://github.com/stephook/stephook-js/commit/13f9c682ac2eaeb889b8a8cb54d5068ffac09aa8), [`eaef01b`](https://github.com/stephook/stephook-js/commit/eaef01bc75d41c466fb4fb3e9b5d099df1d98f05), [`13f9c68`](https://github.com/stephook/stephook-js/commit/13f9c682ac2eaeb889b8a8cb54d5068ffac09aa8)]:
  - @stephook/cli@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [[`5b3e649`](https://github.com/stephook/stephook-js/commit/5b3e649563c9b4eee4d21feeb2f9545a07b790b3), [`70b6493`](https://github.com/stephook/stephook-js/commit/70b6493833eb253175f68f75446303ebd7c010d2)]:
  - @stephook/cli@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`cda3f90`](https://github.com/stephook/stephook-js/commit/cda3f901595eec3f97ce2e1af5ad9707b29a557a), [`0c8b7ef`](https://github.com/stephook/stephook-js/commit/0c8b7ef6344dd3b9893b28023adc9eb9f837d32a), [`13b6dec`](https://github.com/stephook/stephook-js/commit/13b6decb16b534ff61993b23aa8477cd68abf3b4), [`fd4fd62`](https://github.com/stephook/stephook-js/commit/fd4fd6250de14856afc05c8016085f9ee8888b96), [`7f8267e`](https://github.com/stephook/stephook-js/commit/7f8267ed00e603a5456a0d0d49f3675ca56ebb74)]:
  - @stephook/cli@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies [[`9fcd8ba`](https://github.com/stephook/stephook-js/commit/9fcd8ba80d8108f3af1c65c3a9e6dfdc906d588d), [`1dd5dea`](https://github.com/stephook/stephook-js/commit/1dd5deab166f69d670625a1e65213966fa381c72)]:
  - @stephook/cli@0.5.1

## 0.5.0

### Minor Changes

- [#161](https://github.com/stephook/stephook-js/pull/161) [`70e10e3`](https://github.com/stephook/stephook-js/commit/70e10e3fe906afdb847996659c9b336d87ee51b9) Thanks [@spandrelsys](https://github.com/spandrelsys)! - This package now only runs `@stephook/cli`, which holds the CLI's code and its changelog from here on. Both always have the same version. `npx stephook` works as before.

### Patch Changes

- Updated dependencies [[`cb6b7ef`](https://github.com/stephook/stephook-js/commit/cb6b7ef6c0800d6f8f0121f57a99eb80720688d4), [`70e10e3`](https://github.com/stephook/stephook-js/commit/70e10e3fe906afdb847996659c9b336d87ee51b9)]:
  - @stephook/cli@0.5.0
