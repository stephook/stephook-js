---
title: Site settings
description: Name your site, copy its site key, choose the hosts it runs on, install the SDK, make tokens for your build, and send runs to PostHog or Amplitude.
sidebar:
  order: 11
---

Each site has a **Site settings** page. Open a site and choose **Site settings**. Anyone in your
organization can read it. Only an admin can change it, and only an admin sees the tokens.

## The site

- **Name** is how the site appears in StepHook.
- **Brief prefix** is the path your briefs are served under. The default is `/steps`. If you
  change it, the address of every published brief changes with your next publish, so anything that
  links to the old address needs the new one. The page says so before you save.
- **Region** is where your data is kept. It was chosen when your organization was created and does
  not change.

## The site key and the hosts

The **site key** goes in your pages. It is public, so it is safe to show, and it never changes. Use
the **Copy** button beside it.

**Allowed hosts** lists the hostnames your site runs on, one per line, such as `example.com`. Write
the name only: no `https://`, no path, no port and no wildcard. Add `www.example.com` as well as
`example.com` if both serve your site. `localhost` and IP addresses are not allowed.

When you save, StepHook accepts events from a new host within a minute. If a name is not valid, the
page says why beside the field and keeps what you typed.

You need at least one host before your first publish.

## Install the SDK

The page shows two ways to start the SDK, each with your site key filled in. Choose one:

- **With npm.** Install `@stephook/sdk`, then add the import and the one call shown.
- **With a script tag.** Paste the tag into your pages. It names one release of the SDK and the
  hash of that file, so the browser runs only the file you checked.

Neither one needs journeys in your code. They are written in StepHook and served to the SDK.

## Tokens for your build

A token lets your build run `stephook pull` for this site. It can never edit a draft or change
settings. Choose what it may do when you create it:

| Scope           | What the token may do                                  |
| --------------- | ------------------------------------------------------ |
| **Read**        | Pull the site's published data.                        |
| **Read drafts** | Read, and pull the draft, to test it before a publish. |
| **Register**    | Read, and report the site's elements.                  |
| **Publish**     | Read, report elements, and publish.                    |

When you choose **Create token**, the page shows the token once. Copy it into your build's secrets
before you leave: it cannot be shown again, and nothing in the page can recover it. Never put it
in your code.

Each token in the list shows its scope, when it was created and when it was last used. Choose
**Revoke** and confirm to stop one. It stops working within a minute.

## Send runs to PostHog or Amplitude

An admin can have StepHook send each finished run to your PostHog or Amplitude project. See
[Send runs to PostHog or Amplitude](/product-teams/send-runs/).

## When someone else saves first

If another admin saves the same setting while you are editing, your save is not applied. The page
says so. Choose **Reload** to see what is stored now, then make your change again.
