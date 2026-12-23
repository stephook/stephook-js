---
title: Publish, roll back and stop
description: Put your draft live, go back to an earlier version, and stop agents from using an action within about a minute.
sidebar:
  order: 7
---

Everything your team builds in StepHook is a draft until someone publishes it. The **Releases** page
of a site is where you publish, go back to an earlier version, and switch things off when something
goes wrong. None of it needs a release of your website.

Everyone on your team can see the page. Publishing, going back and switching off take an
[editor or an admin](/product-teams/members/).

If your site has a [staging environment](/product-teams/environments/), choose which one you are
looking at under **Environment**. Everything on the page is about that one.

## See what is live

The top of the page shows the version agents get now, who released it and when. If anything has been
killed, a red notice above it says what, with a button to switch it back on.

Two numbers appear on the page:

- A **version** is content: your journeys, catalogs, briefs and settings, as they were when you
  published. A version never changes.
- A **release** is one time that something went live. Going back to version 3 makes a new release of
  version 3. So does switching an action off.

## Publish your draft

![The Releases page before a first publish: what would go live, and the Publish button](../../../assets/dashboard/releases-publish.png)

1. Open **Releases** and read **What a publish would change**. It compares your draft with what is
   live, journey by journey, and shows each field before and after.
2. Fix anything under **to fix before you can publish**. Each problem names the journey and the step
   it is in, and links to it. You can't publish until the list is empty.
3. Choose **Publish…** and read the changes once more.
4. Add a note if it helps. Your colleagues see it in the history.
5. Choose **Publish**.

It takes a few seconds. Agents get the new version within about a minute. A page someone already has
open carries on with the version it loaded.

Advice under **Worth a look** doesn't stop a publish.

A publish covers the whole site, so it also puts live what your colleagues changed in the draft. It
never switches something back on that was killed.

You only ever publish what you were shown. If a colleague saves while you are reading, StepHook
doesn't publish, and shows you the new changes to review.

## Go back to an earlier version

1. Find the version under **History** and choose **Go back…**. To see what is in it first, open the
   version.
2. Read what will change compared with what is live now.
3. Choose **Make version … live**.

This makes a new release with the old content. Your draft stays as it is, so the change you went back
from is still in it, and your next publish puts it live again unless you undo it there first.

What is killed stays killed. An earlier version that breaks a rule StepHook checks today can't go
live, and the page says why.

## Stop an action, or everything

Use a **kill switch** when an action is doing harm and can't wait for a fix.

1. Under **Kill switches**, find the action, or **The whole site**.
2. Choose **Switch off…**, read what will happen, and confirm.

![The Releases page of a live site: version 1 is live, and each action has a Switch off button](../../../assets/dashboard/releases-live.png)

Within about a minute:

- Agents stop getting the action. A link to it opens the page and does nothing more.
- Its briefs leave it out. A brief with no other action in it comes down.
- Your website works as before for everyone who visits it. Only the StepHook action is gone.

A run on a page that is already open isn't cut short.

A kill switch acts on what is live, never on your draft, so nothing unfinished goes live with it. It
stays off through every publish and every rollback, until someone chooses **Switch back on**.

### Kill or switch off in settings?

|                           | Kill switch                   | [Journey settings](/product-teams/journey-settings/) |
| ------------------------- | ----------------------------- | ---------------------------------------------------- |
| **Takes effect**          | Within about a minute         | When you next publish                                |
| **Changes anything else** | No                            | The publish puts your whole draft live               |
| **Use it when**           | Something is wrong, right now | You planned to take the action away                  |

## Read the history

**History** lists every release, newest first: its version, what happened, who did it, when, and
where it stands.

| Status         | What it means                                  |
| -------------- | ---------------------------------------------- |
| **Going live** | It is running now. It takes a few seconds.     |
| **Live**       | This is what agents get.                       |
| **Replaced**   | It was live, until the release after it.       |
| **Failed**     | It did not go live, or StepHook can't be sure. |

Open a version to see everything in it, and what it changed compared with the one before. You can
read it there but not change it.

## If a release fails

The page says what went wrong and offers **Try again**. Trying again is safe. Nothing in your draft is
lost.

The message also says what agents have meanwhile. Usually that is still the old version. If it says
some pages may already get the new version, try again, so that every page has the same one.

If someone else's release is running, wait a few seconds for it to end. A kill does that by itself.
