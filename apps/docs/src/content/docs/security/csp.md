---
title: Content Security Policy
description: The host to allow, and when the SDK makes no request at all.
draft: true
sidebar:
  order: 3
---

## No site key, no request

If you give the SDK no site key, it makes no network request. It runs only the local test data you
give it, and that is all.

## With a site key

With a site key, the SDK fetches your site bundle from `cdn.stephook.com`, and sends journey
events to `e.stephook.com`. Allow both hosts in `connect-src`:

```text
connect-src 'self' https://cdn.stephook.com https://e.stephook.com
```

The request for the bundle carries no cookies. It waits three seconds, and then the page carries
on without it.

Events are sent with `navigator.sendBeacon`, to the address your site bundle names. Nothing waits
for an answer. If your policy blocks the host, the events are lost and the page carries on.

## Loading the runtime from a CDN

A site without a build can load the runtime with a script tag from a public npm CDN. Allow that CDN
in `script-src`, and add the Subresource Integrity hash for the version you pin.

## Briefs

Your [brief route](/sdk/serve-briefs/) fetches your site's bundle from `cdn.stephook.com` on your
server, not in the browser, so it needs nothing in your Content Security Policy. If your server
limits outgoing requests, allow `https://cdn.stephook.com`.
