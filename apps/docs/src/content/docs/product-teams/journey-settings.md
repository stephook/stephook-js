---
title: Journey settings
description: Switch a journey on or off, choose how agents reach it, and choose which confirmations a run must pass, without a release.
sidebar:
  order: 6
---

Each journey has a **Settings** tab. It holds what your team can change without a developer or a
release: whether agents can use the journey, how they reach it, and which confirmations a run must
pass.

Open a site, choose **Journeys**, open a journey and choose **Settings**.

![The Settings tab of a journey: on or off, and a choice for each way in](../../../assets/dashboard/journey-settings.png)

Settings are part of the draft, like the journey's steps. Saving them changes nothing on your site.
After a save the page says "Saved as a draft. Publish to make it live." and links to **Releases**.

## On or off

**Agents can use this journey** is on unless someone turns it off. Off takes the action away from
every agent at the next publish, whatever the other settings say. The journey stays in the draft,
and the journey list shows it as **Switched off** once published. To stop an action right away, use its
[kill switch](/product-teams/publish/#stop-an-action-or-everything) instead.

## Ways in

Each way in, such as WebMCP, has three choices:

- **As the journey says**: follow the journey's own choice, shown in brackets.
- **On**: offer the action this way, whatever the journey says.
- **Off**: don't offer it this way.

An action offered through WebMCP needs an action name and an action description. Set them on the
**Edit** tab.

## Confirmations

A confirmation is a control on your page where the person commits, such as a **Pay** button. The
tab lists every confirmation step, inside branches too, with what the journey says beside it.

An agent always stops at a confirmation for the person. Turning **required** off only means a run
that never passes that step can still count as completed. A link never submits: it stops at the
first confirmation, whatever is set here.

A step needs an ID before a setting can name it. If a step shows "Give this step an ID on the Edit
tab to change it here", add one on the **Edit** tab.

## Problems the check finds

Each save runs the same check a publish runs. A problem shows under the setting it is about. A
setting for a step the journey no longer has is a warning: the setting does nothing until the step
comes back.

## When someone else saved first

If a colleague saved the site's settings after you opened the tab, your save stops and the page
shows both versions for this journey. Choose **Keep mine** to save yours on top of theirs, or
**Keep theirs** to drop your change.

## Who can change settings

Editors and admins. Viewers see the tab read-only.

## Not here yet

Choosing which agents can use a journey comes with a later release. Until then every agent gets
the same settings.
