---
title: Confirmation
description: How a confirm step waits for the user on your site's own control, the three levels, and why no argument skips one.
draft: true
sidebar:
  order: 5
---

import { Code } from '@astrojs/starlight/components';
import payOrder from '../../../samples/pay-order.journey.json?raw';

Some steps only the account holder should pass: placing the order, sending the payment, sharing
their details. In a journey, that step is a `confirm`. It names your site's own control, such as
the "Place order" button, and the run waits there until the user answers on it.

<Code code={payOrder} lang="json" title="pay-order.journey.json" />

## Your control, the user's answer

A `confirm` step points at an element your page already has, marked like any other. StepHook adds
no dialog and no button. The user approves by pressing your control, and declines by pressing the
one you offer for that, or by leaving.

Nothing gets past a confirmation without the user:

- **A link** fills the page up to its first `confirm` and stops there, every time. The user reviews
  the page and presses your button.
- **`perform`**, behind the WebMCP tool and your own code, waits at the step. It never presses the
  control, and no argument or option skips it. See [how a journey is performed](/sdk/perform/).
- **The WebMCP tool** answers `waiting_for_confirmation` and tells the agent to ask the user. The
  agent calls again later to hear how it went.

When the user approves, the run goes on with the steps after it. When they decline, the run ends
`declined`.

## Levels

`level` says how your control confirms, so results can tell a plain approval from a stronger one.
StepHook never does the checking itself: your site does, as it does for every visitor.

| Level         | What your site does                                                                         |
| ------------- | ------------------------------------------------------------------------------------------- |
| `ask`         | The default. The user presses your control.                                                 |
| `passkey`     | Your control asks for a passkey or another WebAuthn check before it goes on.                |
| `out-of-band` | The user approves somewhere else, such as in your app on their phone. Your page shows that. |

With `out-of-band`, pressing your control only asks for approval elsewhere. The step is approved
when the element named by `approved` appears on the page, such as a message that says "Approved in the app".
In the sample, the user confirms the order with a passkey and then approves the payment in the app.

## What your product team can change

Your product team can mark a confirmation as not required in the site's settings, when the step
asks nothing the user must check. A run then goes on past it, and `perform` doesn't wait there. A
link still stops at it, whatever settings say. Settings are the only way: no argument, option or
code on the page skips a confirmation.

Only an `ask` confirmation can be made optional. A `passkey` or `out-of-band` step is one only the
account holder can pass, so it stops every run: validation refuses settings or a journey that mark
one as not required, and the SDK ignores such a setting in an older bundle.

Each answer is a `confirm` [event](/sdk/events/) with the level and whether the user approved,
declined, or left it until the run went stale.
