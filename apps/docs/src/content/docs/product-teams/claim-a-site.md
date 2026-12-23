---
title: Claim a site
description: Look at a site a coding agent set up before you had an account, and take it into your organization.
draft: true
sidebar:
  order: 3
---

A coding agent can set up a StepHook site before anyone has an account. It registers the site's
elements and drafts journeys and catalogs. Nothing it makes can reach agents until a person claims
the site, reads the journeys and publishes.

## Open the link

The coding agent gives you a link that starts with `app.stephook.com/claim/`. Open it and choose
**Sign in or sign up**. You come back to the same link.

The page shows everything the site holds: its journeys, elements and catalogs, its site key, when it
was made and on which machine. What you see is what you get. Names are plain text, because StepHook
does not know who wrote them.

## Claim it

Choose **Claim this site**. The site joins the organization the page names. If you are in more than
one organization, switch at the top of the page first.

- Only an admin can claim. An editor or a viewer can look, then send the link to an admin.
- The site counts towards your plan's sites.
- Claim a site only if you or someone on your team asked for it.

## After you claim

The site opens on its [Overview](/product-teams/your-site/). Its site key is the same, so nothing in your
code changes. The site and its journeys start switched off:

1. Read each journey, and switch on the ones you want.
2. Under **Site settings**, add your website's host and choose **Switch the site on**.
3. Publish.

## If the link doesn't work

A link works once, for an hour. The page says the same thing whether the link has expired, was
already used or never existed. Ask for a new link: `npx stephook claim`, run in the project and on the
machine the site was set up on, prints one.

A site that nobody claims is deleted 72 hours after it was made.
