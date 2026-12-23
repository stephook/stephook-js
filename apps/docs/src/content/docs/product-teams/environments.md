---
title: Try changes on staging first
description: Give your test site its own copy of your StepHook setup, publish there first, and promote what worked to production.
sidebar:
  label: Environments
  order: 8
---

A site starts with one environment, **production**: your live website. If you also have a test site,
add **staging**. You can then publish there, try it, and give production exactly what you tried.

## What each environment has

| Of its own                                | Shared by both                                     |
| ----------------------------------------- | -------------------------------------------------- |
| Its site key and allowed hosts            | The draft: journeys, catalogs, briefs and settings |
| The version that is live, and its history | The version numbers                                |
| Its kill switches                         | The elements your developers marked                |
| Its results                               | Members, tokens and alerts                         |

There is one draft. What a colleague saves is in the next publish, whichever environment you publish
to.

## Add staging

You need to be an [admin](/product-teams/members/).

1. Open **Site settings** and find **Staging**.
2. Under **Staging hosts**, enter the hostnames of your test site, one per line, such as
   `staging.example.com`.
3. Choose **Add staging**.
4. Under **Install the SDK**, choose **Staging**, and give your developers what it shows. Your test
   site needs staging's site key, and your live site keeps the one it has.

Each site key works only on its own hosts. On any other website, no journey runs and StepHook takes no
events.

A site has at most these two environments. Staging can't be renamed, or removed once you add it.

## Publish to staging

1. Open **Releases** and choose **staging** under **Environment**.
2. [Publish](/product-teams/publish/#publish-your-draft) as usual.

Production doesn't change. Try your journeys on the test site, and look at their runs under
**Results** with staging chosen.

## Promote to production

Editors and admins can promote.

1. On **Releases**, with **staging** chosen, choose **Promote to production…**. You see it when
   staging and production have different versions live.
2. Read what will change, compared with what is live in production now.
3. Choose **Promote to production**.

Agents on your live site get the new version within about a minute, and the page moves to
production's releases.

- **You promote what you tried, not the draft.** Changes saved since then stay in the draft.
- **What is switched off in production stays off.** Kill switches are not promoted.
- **If someone publishes to staging while you are reading**, StepHook doesn't promote. Look at what is
  live in staging now, then try again.

If something is wrong afterwards, [go back](/product-teams/publish/#go-back-to-an-earlier-version) in
production. Staging stays as it is.

## If a promote is refused

StepHook checks the content again with production's hosts. A brief that contains a full address, such
as `https://staging.example.com/quote`, passes in staging and is refused in production. Leave full
addresses out of your briefs. StepHook adds the links to your journeys itself, with the right host.

## What staging doesn't do

- Runs in staging are not [sent to PostHog or Amplitude](/product-teams/send-runs/).
- You can still publish straight to production. Nothing makes you go through staging.
