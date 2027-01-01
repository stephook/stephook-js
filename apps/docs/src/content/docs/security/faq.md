---
title: Security review FAQ
description: Short answers to the questions security questionnaires ask most, each with a link to the detail.
sidebar:
  order: 7
---

Short answers for security reviewers, each with a link to the detail. They describe what is built
today. The [last section](#not-available-today) lists what isn't.

## The code on our pages

**Does StepHook run its own code on our pages?** No. The SDK is code you choose: you bundle
`@stephook/sdk` from npm, or load the one-file build from a public npm CDN with a pinned version and
a Subresource Integrity hash. StepHook serves only data. See the [security model](/security/model/).

**Can StepHook change what our visitors see?** No. The SDK shows no interface of its own, adds no
text, and acts only on the elements a journey's steps name with your markers.

**Is the SDK open source?** Yes, under the Apache License 2.0. You can read and build it from its
[repository](https://github.com/stephook/stephook-js). Packages
are published from GitHub Actions with npm provenance, and each release has an SBOM.

**What if StepHook's servers were compromised?** An attacker could not send code to your pages,
because the SDK runs no code from StepHook. To change what a journey does, they would also need
StepHook's signing keys: the SDK checks two signatures on every bundle with public keys that ship
inside it. A journey can only fill, choose, click, wait, confirm, branch and read on your marked
elements, and it always stops for the user at a confirmation. See
[bundle signing](/security/settings-signing/).

## What agents can do

**Can an agent do more through StepHook than a person can?** No. A journey uses only your visible
page, and has no step that runs code. A [tool that calls your API](/sdk/api-tools/) makes only calls your
developers listed, as the signed-in user, and your service checks them.

**Can an agent complete a payment or other change without the user?** No. A journey stops at every
`confirm` step until the user presses your own control, and a tool that calls your API to change something
waits for the yes that your own code asks for. The user types
passwords, payment details and one-time codes: `stephook check` fails a journey that takes one.

**Does StepHook block or trap bots?** No. It estimates whether a visitor is an agent, for results
only, and never sets traps. Your own firewall stays in charge of who may reach your site.

## Data

**Does StepHook collect what our users type?** No. Events describe where a journey is, never the
values in it. See [data collected](/security/data/).

**Does the SDK set cookies?** No. It keeps the state of a run in the tab's `sessionStorage` and a
copy of your bundle in `localStorage`, and sends neither anywhere. While a journey has an
experiment, `sessionStorage` also keeps the ID of the description the visit was given. Events carry
that ID, which is the same for everyone who reads the description.

**Does StepHook store IP addresses?** Events are stored without them. The firewall in front of
event ingest sees the address of each request, to limit how many one address may send.

**How long are events kept?** Raw events are deleted after 90 days. Results, which are counts, are kept
until you delete the site or the organization. See [data collected](/security/data/).

**Can we delete our data?** Yes. An admin can delete a site or the whole organization in the dashboard.
See [deleting your data](/security/data/#deleting-your-data).

**Where is our data?** In the region your organization chose at sign-up. See
[regions and subprocessors](/security/regions/).

**Can we use StepHook without sending anything?** Yes. Without a site key, the SDK sends nothing
and asks StepHook for nothing. See [working without an account](/guides/offline/).

## StepHook's service

**How do people sign in to StepHook?** With an email address and a password or a passkey, and
optionally an authenticator app as a second factor.

**Who in our organization can change journeys?** Members have one of four roles: `admin`,
`editor`, `contributor` or `viewer`. A contributor can publish to staging and not to production.
Viewers can only read. The [audit log](/product-teams/audit-log/) shows who changed each draft, element
and setting, and who published, and when.

**How are tenants kept apart?** Every record carries its organization's id, every query is scoped to
it, and the database enforces the same rule with row-level security as a second guard.

**Is data encrypted?** Yes, in transit with TLS and at rest with AWS-managed encryption.

**How do we stop everything quickly?** With a kill switch: one journey or the whole site, without a
release of your site. It takes effect within about a minute. See
[kill switches](/security/kill-switches/).

**Where are the signing keys?** In AWS Key Management Service, and they can't leave it. See
[bundle signing](/security/settings-signing/#where-the-signing-keys-are-kept).

**Is StepHook ready for quantum computers?** Bundles are post-quantum ready: each one also carries an
ML-DSA-65 signature. Only browsers that support the algorithm check it. See
[bundle signing](/security/settings-signing/#post-quantum-ready).

## Not available today

- A SOC 2 or ISO 27001 report.
- An approval step before a publish.
- Single sign-on with your company's identity provider.
- A region outside the United States.

To report a vulnerability, see [report a vulnerability](/security/report/).
