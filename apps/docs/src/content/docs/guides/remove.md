---
title: Remove StepHook
description: Take StepHook off your site in the order that breaks nothing, and delete what it holds.
sidebar:
  order: 9
---

Your page works without StepHook, because StepHook never changed it. Remove it in this order, so that
no agent is sent to something that is half gone.

## 1. Stop agents first

In the dashboard, open **Releases**. Under **Kill switches**, switch off **The whole site**. Within
about a minute agents get no journey, a link to one opens your page and fills in nothing, and your briefs
answer `404`. You can switch it back on if you change your mind.

## 2. Take it out of your code

- **The SDK.** Remove the import and the `stephook.init` call, then `npm uninstall @stephook/sdk stephook`.
  With a script tag, remove the tag, and the WebMCP polyfill's tag if you added it for StepHook.
- **The brief route,** or the rewrite on a static host. Remove the lines in `llms.txt` and `robots.txt`
  that point to your briefs.
- **The markers.** `data-stephook-key` and `data-stephook-value` do nothing on their own, so they can go
  when it suits you. Check first that no test or style of yours uses them.
- **Your Content Security Policy.** Remove `cdn.stephook.com` and `e.stephook.com`, and the two jsDelivr
  addresses.
- **CI.** Remove the steps that run `stephook`, the journey tests and the `STEPHOOK_TOKEN` secret.
- **Files.** Delete `stephook.config.ts`, and the `.stephook` folder if an earlier version of the CLI made
  one. Drafts and pulled journeys are [in your home folder](/cli/drafts/#where-drafts-are-kept): delete the
  `stephook` folder there, unless another project of yours uses it.

If you use the StepHook MCP server with a coding agent, remove its entry there too.

## 3. What is left in your visitors' browsers

The SDK saved a copy of your site bundle, and the state of a run in progress. Neither holds what a person
typed on your page. Run state goes when the tab closes. The bundle stays in `localStorage` until the
visitor clears it, and nothing reads it. To clear it yourself, remove the keys that start with
`stephook:`.

## 4. Delete your data

An admin can [delete the site](/product-teams/site-settings/#delete-the-site) in **Site settings**, or
[the whole organization](/product-teams/members/#delete-the-organization) under **Members**. StepHook
erases it after seven days. [Deleting your data](/security/data/#deleting-your-data) says what goes and
when.

Then run `npx stephook logout` on each machine that signed in.
