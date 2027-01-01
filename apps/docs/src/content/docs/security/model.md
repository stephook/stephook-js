---
title: Security model
description: What StepHook serves, what it never does to your page, and where the trust boundaries are.
sidebar:
  order: 1
---

StepHook adds a way for AI agents to do tasks on your site. It does this through your page as it
is. This page says what that means for trust.

## What StepHook serves

StepHook serves data, never code that runs on your page.

- **The runtime is code you choose.** You bundle `@stephook/sdk` into your own build. A site
  without a build can load the same file from a public npm CDN. Pin the version and add a
  Subresource Integrity hash, so the page runs exactly that file.
- **What StepHook serves is your site bundle.** It is JSON. It holds your journeys as lists of
  steps on marked elements, which of them are on, the text agents see, and which steps need the
  person to confirm. It holds no script, and the SDK never runs anything from it.
- **The bundle is signed.** The SDK uses it only if the signatures check out. See
  [Bundle signing](/security/settings-signing/).

## What StepHook never does to your page

- It never changes what a visitor sees. The SDK shows no interface of its own on your site.
- It never acts on a different element than the one a step names. If an element isn't the kind the
  step needs, the step fails with an error.
- It never adds text for agents that a visitor can't see.

## An agent can do what a person can do

A journey is a list of steps on your visible page. An agent that uses one can fill in the fields,
press the buttons and read the values a person could. It can't do more through StepHook.

Where a step needs the person to approve something, it waits for the person to press the site's
own button. The SDK doesn't press it.

A [tool that calls your API](/sdk/api-tools/) doesn't go through the page. It can make only the calls your
developers listed in the page's code, with what that page could send as the signed-in user. A change
waits for the yes your code asks for.

## Trust boundaries

| Who or what              | Trusted to                                                                      |
| ------------------------ | ------------------------------------------------------------------------------- |
| Your page and your build | Run the SDK, and add the markers journeys point at                              |
| StepHook's site bundle   | Say which steps a journey has, on your marked elements, and switch it on or off |
| The person               | Approve what a journey asks them to                                             |
| The agent                | Nothing beyond what the page already allows a visitor                           |

## StepHook's own service

- **Sign-in** is by email address with a password or a passkey, with an optional authenticator app
  as a second factor.
- **Roles.** Each member of an organization is an `admin`, an `editor`, a `contributor` or a
  `viewer`. See
  [members and roles](/product-teams/members/).
- **A record of changes.** StepHook records who changed a draft, an element, a setting, a token or a
  member, and who published, rolled back or stopped something. The service that writes the record can
  add to it, but can't change or remove an entry. An admin reads and
  exports it on the [Audit log](/product-teams/audit-log/) page.
- **Command line sign-ins can't publish.** A sign-in with `stephook login` lasts 30 days and can never
  publish, stop a journey or change members. A site token does only what its scope says.
- **Tenants are kept apart** by organization id on every record and query, with the database's
  row-level security as a second guard.
- **Encryption.** TLS in transit, and AWS-managed encryption at rest.
- **Signing keys** are in a key management service and never leave it. See
  [where the keys are kept](/security/settings-signing/#where-the-signing-keys-are-kept).
- **Event ingest** keeps a batch only when it comes from one of the site's allowed hosts. It answers
  every batch the same way, so a page can't learn which site keys exist.

Each organization's data stays in the region it chose. See
[regions and subprocessors](/security/regions/).
