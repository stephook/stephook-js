---
title: Security
description: What StepHook can and cannot do on your site.
sidebar:
  label: Overview
  order: 0
---

This section is for the person who reviews StepHook for your company. It describes what is built and
running today. Where something is planned or missing, the page says so.

- [**Security model.**](/security/model/) What StepHook serves, what it never does to your page, and where the trust
  boundaries are.
- [**Bundle signing.**](/security/settings-signing/) How StepHook signs the file that holds your
  journeys and their settings, how the SDK checks it, and where the keys are kept.
- [**Content Security Policy.**](/security/csp/) The two hosts to allow, and what each request is for.
- [**Data collected.**](/security/data/) What a journey event holds, and what never leaves the page.
- [**Kill switches.**](/security/kill-switches/) How to stop one journey, or all of them, and what happens when the bundle can't
  be fetched.
- [**Regions and subprocessors.**](/security/regions/) Where your organization's data is kept, what is global, and which
  companies process it.
- [**Review FAQ.**](/security/faq/) Short answers to common security questionnaire items.
- [**Report a vulnerability.**](/security/report/) How to tell us about a security problem privately.

Internal runbooks and operating details aren't published. To ask a question this section doesn't
answer, write to `hello@stephook.com`.

## No network request without a site key

Without a site key, a page on the web makes no network request for StepHook: not to us, and not to
anyone else. A page on your own machine asks only `stephook dev`, on that same machine.
Every event goes only to the handlers you add with `stephook.on`, on the page. With a site key,
events also go to StepHook, in batches, to the address your site bundle names. No event holds what
a person typed or what the page showed.

- **In production** you always have a site key. The SDK then fetches your site's bundle from
  StepHook. That request is data only: StepHook never sends code to your page.
- **In local development and tests** you can run with no site key, and nothing leaves your machine.
- **The script tag** loads the SDK's own file from a public npm CDN, pinned to a version with an
  SRI hash. That file is the only code involved, and StepHook does not host it.

A test runs a journey from start to goal with no site key in Chromium, Firefox and WebKit, and
fails on any request the SDK makes.
