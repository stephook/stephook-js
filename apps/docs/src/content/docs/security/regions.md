---
title: Regions and subprocessors
description: Where StepHook keeps your organization's data, what is global, and which companies process it.
sidebar:
  order: 6
---

## Your region

Each organization chooses a region when it signs up, and its data stays there. The region doesn't
change later. Your site keys start with the region's prefix, so every request names its region.

| Region        | Where                              | Status  |
| ------------- | ---------------------------------- | ------- |
| United States | AWS US East (N. Virginia)          | Built   |
| Europe        | An AWS region in the EU            | Planned |
| Canada        | An AWS region in Canada, on demand | Planned |

Only the United States region is open today. For now, StepHook is for organizations in the United States,
and in Canada outside Quebec.

What stays in your region:

- Your journeys, catalogs, briefs and settings, and their history.
- The events your pages send, and the results built from them.
- Your export destinations and their keys.

## What is global

A few things are kept in one place for every region, as most hosted services do:

- **Sign-in.** People's accounts (name, email address, sign-in methods) and which organizations
  they belong to, with their roles. So one person can sign in once and belong to organizations in
  different regions.
- **The site registry.** For each site key: its organization, region, allowed hosts and whether it
  is on. It holds no content.
- **The CDN.** Your signed site bundle and briefs are served from AWS CloudFront's edge locations
  around the world, close to your visitors. They hold no personal data.

## Subprocessors

| Company             | What for                                                                              | Where                                       |
| ------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| Amazon Web Services | Hosting, databases, storage, the CDN, sign-in (Amazon Cognito) and email (Amazon SES) | Your region; global for sign-in and the CDN |

That is the whole list today. We will update this page before we add another, and say what it is
for.

PostHog and Amplitude aren't subprocessors of StepHook. StepHook sends them events only when your
organization adds one as a destination, with your own key, so they act for you.

The SDK's code is published to npm, and a site that loads it with a script tag fetches it from a
public npm CDN. Neither receives any data from StepHook.

## Planned

- **The EU region**, and a Canadian region on demand.
- **A dedicated cell** (its own AWS account and network) for an organization that needs one, by
  exception.
