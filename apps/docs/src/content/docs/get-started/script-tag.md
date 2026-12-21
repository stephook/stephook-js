---
title: Quickstart with a script tag
description: Add StepHook to a site that has no build step, with one script tag, and open a journey by a link.
draft: true
sidebar:
  order: 3.5
---

Use this if your pages are plain HTML, or a template, with no bundler. It needs no install.

## 1. Add the script tag

Load the build from jsDelivr, which serves it from the npm package. Pin a version and add its hash, so
the browser refuses any file that differs from the one you checked. Put it at the end of `<body>`,
with your site key in `data-site-key`:

```html
<script
  src="https://cdn.jsdelivr.net/npm/@stephook/sdk@0.3.0/dist/browser.global.js"
  integrity="sha384-7pKXvdaNLT84+3nV5QcACVhSD62NDFKX501UNxjuq6UMcDS3IElgSdlrROLYmybQ"
  crossorigin="anonymous"
  data-site-key="YOUR_SITE_KEY"
></script>
```

That hash is for version 0.3.0. For another version, compute it from the file:

```sh
curl -sL https://cdn.jsdelivr.net/npm/@stephook/sdk@VERSION/dist/browser.global.js \
  | openssl dgst -sha384 -binary | openssl base64 -A
```

and write the result after `sha384-`. The script is one self-contained file, so the hash covers all the
code it runs. StepHook's own servers send only data, never code. Without a site key the script makes
no network request, and it sets `window.stephook`.

In development, add `data-debug` to the tag to see each step error in the console. With it,
`data-bundle-url` points the script at `stephook dev` on another port, on a page on your machine
only. You can also follow every event with `window.stephook.on('event', console.log)`.

## 2. Mark your elements

```html
<input data-stephook-key="book-date" type="date" />
<button data-stephook-key="book-submit">Book</button>
```

Put the key on the control itself. [Markers](/sdk/markers/) lists what each kind of step can use.

## 3. Get a site key

Run `npx stephook login` once on any machine with Node. It opens StepHook in your browser, where you
sign in or sign up for the free tier, and it prints your site key. Put the key in `data-site-key`.
[Sign in, link and pull](/cli/sign-in/) has the detail.

## 4. Build the journey, then open it by a link

Your product team builds the journey from your markers in the StepHook dashboard and publishes it.
Then a link opens your page with the journey's values filled in, as far as the first `confirm`:

```text
https://shop.example/book#sh.journey=book-table&sh.book-date=2027-03-01
```

[Links to a journey](/sdk/links/) says what a link can and cannot do. If a journey offers WebMCP to
agents and the browser has none yet, [Install](/get-started/install/) shows the polyfill tag.
