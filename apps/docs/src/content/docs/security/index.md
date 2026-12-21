---
title: Security
description: What StepHook can and cannot do on your site.
sidebar:
  label: Overview
  order: 0
---

This section is written for the person who reviews StepHook for your company. It is a draft. Each
page says what is built today and marks what is planned.

- **Security model.** What StepHook serves, what it never does to your page, and where the trust
  boundaries are.
- **Bundle signing.** How the SDK checks the file that holds your journeys and their settings.
- **Content Security Policy.** The one host to allow, and when the SDK makes no request at all.
- **Data collected.** What a journey event holds, and what never leaves the page.
- **Kill switches.** How to stop one journey, or all of them, and what happens when the bundle can't
  be fetched.
- **Regions and subprocessors.** Where your organization's data is kept, what is global, and which
  companies process it.
- **Review FAQ.** Short answers to common security questionnaire items.
- **Report a vulnerability.** How to tell us about a security problem privately.

Internal runbooks and operating details aren't published. To ask a question this section doesn't
answer, or to report a vulnerability, follow the policy in
[SECURITY.md](https://github.com/stephook/stephook-js/blob/main/SECURITY.md).

## No network request without a site key

Without a site key, the SDK makes no network request: not to StepHook, and not to anyone else.
Every event goes only to the handlers you add with `stephook.on`, on the page. With a site key,
events also go to StepHook, in batches, to the address your site bundle names. No event holds what
a person typed or what the page showed.

- **In production** you always have a site key. The SDK then fetches your site's bundle from
  StepHook. That request is data only: StepHook never sends code to your page.
- **In local development and tests** you can run with no site key, and nothing leaves the page.
- **The script tag** loads the SDK's own file from a public npm CDN, pinned to a version with an
  SRI hash. That file is the only code involved, and StepHook does not host it.

A test runs a journey from start to goal with no site key in Chromium, Firefox and WebKit, and
fails on any request the SDK makes.
