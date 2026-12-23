---
title: Bundle signing
description: How StepHook signs the bundle that holds your journeys, how the SDK checks it, and how the signing keys are kept and changed.
sidebar:
  order: 2
---

Your site bundle holds what StepHook publishes for your site: its journeys, catalogs and briefs,
their settings, and what is stopped. It changes what agents can do on your site without a release.
StepHook signs each bundle, and the SDK uses it only if its signatures are valid. Someone who
changes the bundle on its way to the page, or on the server that hosts it, can't change what your
journeys do.

## How a bundle is checked

- StepHook signs the exact bytes of the bundle twice: with ES256 (ECDSA on the P-256 curve with
  SHA-256) and with ML-DSA-65, a post-quantum algorithm.
- Every browser checks ES256. A browser that supports ML-DSA-65 checks that too, and then both must
  be valid.
- The public keys ship inside the SDK, for both algorithms: the keys in use and the ones that will
  follow them. There is no address to fetch keys from, so there is none to attack.
- The browser's own Web Crypto does the checks. The SDK ships no cryptography code of its own.
- The bundle names its site, so a bundle signed for another site is rejected.
- Each release has a higher number than the last. The SDK rejects a bundle older than the one it
  has. Going back to earlier content is a new release with a higher number.
- StepHook signs each bundle for seven days (`expiresAt`) and signs it again before they are over.
  The SDK rejects a bundle past that time, or without one. A browser that has never seen your site
  can't be given a bundle from months ago in place of today's.

If a bundle fails any check, the page carries on with the last good one saved in the browser. With
none saved, it runs no journey. The saved copy counts until its own time is over. Then it runs no
journey until a new bundle arrives. The same holds for a page that is left open past that time.

The check uses the visitor's clock. On a device whose clock is days ahead, no journey runs.

The saved copy keeps its signatures, and the SDK checks them again on every page. Until it has, the
saved copy can only stop journeys. It brings no journey, and a script that edits the copy can't
change your tools' text, turn off a confirmation or block a later bundle.

Web Crypto needs HTTPS, so on a page without it a bundle is never used.

## Briefs

A [brief](/reference/briefs/) is text that agents read on your own domain, so it gets the same
protection. The [`brief()` function](/sdk/serve-briefs/) on your server fetches the signed bundle,
runs the checks above, and writes the brief from it. It serves nothing from a bundle that fails
one.

A static host that rewrites to StepHook's address can't check a signature. It passes on what
that address answers.

## Post-quantum ready

ES256 is secure against today's computers, but a large enough quantum computer could forge its
signatures. ML-DSA-65 is designed to resist one, so every bundle carries that signature as well.

**It protects only visitors whose browser can check it.** As of December 2026, Chrome and Edge
can, and Firefox and Safari can't. For those visitors, ES256 is the only check. We don't send them a
JavaScript version of ML-DSA-65 instead.

The rest needs nothing from you:

- The SDK already holds the ML-DSA-65 keys, so no later release has to add them. They make the
  script tag about 7 kB larger. In the npm build they load only when a bundle arrives.
- When a browser adds ML-DSA-65, the SDK you already have starts to require it there.
- Once all the browsers we support have it, an SDK release will require both signatures everywhere.
- Each signature names its algorithm, and the SDK ignores one it has no key for. We can add another
  algorithm to bundles later without breaking your site.

## Check a file yourself

`@stephook/sdk/sign` exports the checks a page runs, for tests and tools. `verifyBundle(file)`
takes the file as served, parsed from JSON, and answers with the signed text (`{ payload }`) or
with why the file was rejected (`{ rejected: 'bad_signature' }`).
`verifyFlags(file)` does the same for [StepHook's own switch](/security/kill-switches/#stephooks-own-switch).
Without a second argument, both use the keys inside the SDK.

An ES256 signature is the 64 bytes `r || s` in base64url. The same signature in DER is rejected as
`bad_signature`.

## In development

`stephook dev` serves a bundle from your own machine, and nobody signs it. The SDK uses it only
when `debug` is on and the page itself is on your machine: `localhost`, a name that ends in
`.localhost`, `127.0.0.1` or `::1`. On any other host it ignores the local bundle, warns once in the
console, and loads the signed one.

## Where the signing keys are kept

- **The private keys never leave AWS Key Management Service.** They are made there, and no person or
  program can read one. StepHook asks the service for each signature.
- **One role can sign a bundle:** that of the function that makes releases. The keys' own policy says
  so, and no other part of StepHook has the permission.
- **The switch has keys of its own.** The role that signs bundles can't sign
  [StepHook's own switch](/security/kill-switches/#stephooks-own-switch), and the role that signs the
  switch can't sign a bundle.
- **Test systems use other keys,** in another AWS account. The SDK doesn't hold them, so it refuses
  what they sign.

## How keys are changed

There are always two generations of bundle keys: the one that signs and the next. The SDK on your
pages already holds the public half of both.

- **To change keys,** StepHook starts to sign with the next generation. Nothing changes on your site.
- **Then a new SDK release** holds the generation after that one, and drops the old one.
- **What it asks of you:** update the SDK from time to time. A version that is two generations behind
  refuses new bundles, and runs no journey once its saved copy runs out.
- **If a key were misused,** StepHook would sign with the other generation at once, and release an SDK
  that no longer trusts the first. A site is protected once it has updated.
