---
title: Quickstart with a script tag
description: Add StepHook to a site that has no build step, with one script tag, and open a journey by a link.
sidebar:
  order: 3.5
---

Use this if your pages are plain HTML, or a template, with no bundler. It needs no install. The
whole page takes about ten minutes. Every snippet on it comes from the
[plain HTML example](https://github.com/stephook/stephook-js/tree/main/examples/html), which the
repository's tests run.

## 1. Get a site key

Run `npx stephook login` once on any machine with Node 22.18 or newer. It opens StepHook in your browser,
where you sign in or sign up for the free tier, and it prints your site key. [Sign in, link and pull](/cli/sign-in/)
has the detail.

## 2. Add the script tag

Load the build from jsDelivr, which serves it from the npm package. Pin a version and add its hash, so
the browser refuses any file that differs from the one you checked. Put it at the end of `<body>`,
with your site key in `data-site-key`:

```html
<script
  src="https://cdn.jsdelivr.net/npm/@stephook/sdk@0.6.0/dist/browser.global.js"
  integrity="sha384-KE7x9AF5letLf421SfnIEnwfQIWWSCK7B4LrcQsBHVat9xh9PZrV5B+QIT0Q5RFa"
  crossorigin="anonymous"
  data-site-key="YOUR_SITE_KEY"
></script>
```

That hash is for version 0.6.0. For another version, compute it from the file:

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

## 3. Mark your elements

```html
<input data-stephook-key="book-date" type="date" />
<button data-stephook-key="book-submit">Book</button>
```

Put the key on the control itself. [Markers](/sdk/markers/) lists what each kind of step can use.

Then tell StepHook which keys your pages have, so your product team can build on them. With Node:

```sh
npx stephook init
npx stephook link
npx stephook register
```

With no Node tooling, add each key by hand on the Elements page of the dashboard instead. Either
way, a journey can only use a key that is registered, and `data-stephook-key` stays the only thing
your page says about it.

## 4. Build the journey

Your product team builds the journey in the StepHook dashboard from those elements, gives it its
start page, and publishes it. Nothing about the journey goes into your pages. Once it is published,
a link opens your page with the journey's values filled in, as far as the first `confirm`, or the first
button that isn't one:

```text
https://shop.example/book#sh.journey=book-table&sh.book-date=2027-03-01
```

[Links to a journey](/sdk/links/) says what a link can and cannot do. If a journey offers WebMCP to
agents and the browser has none yet, [Install](/get-started/install/) shows the polyfill tag.

## 5. Serve a brief

A brief is a short page on your own domain that tells an agent which link to make. If your site has
any server, add one route that calls `brief()` from `@stephook/sdk/server`:
[Serve your briefs](/sdk/serve-briefs/) has it for each framework. A fully static host has no
function to run, so it rewrites the brief path to StepHook instead. That page has the rewrite for
Netlify, Vercel and CloudFront, and says why it must be a rewrite, not a redirect.

## 6. Try it with an agent

Give your agent the address of the brief, such as `https://shop.example/steps/book`, and a request
("book me a table for two on 1 March"). The agent reads the brief and gives you a link. Open it: the
page fills in and stops at your own confirm button, which only you press.

To watch the run, listen on the page. The script sets `window.stephook`, so add this right after the
tag, and look in the browser console:

```html
<script>
  stephook.on('event', (event) => console.log(event.type, event));
</script>
```

You see `link_performed`, then `confirm` when you answer it, then `run_ended`. [Events](/sdk/events/)
lists them all. To try the link with no agent, paste the link into the address bar yourself.
