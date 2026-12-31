---
title: Quickstart with a script tag
description: Add StepHook to a site that has no build step, with one script tag, and run a journey on it.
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
  src="https://cdn.jsdelivr.net/npm/@stephook/sdk@0.14.1/dist/browser.global.js"
  integrity="sha384-Ol3gLMW6Jpnw+3C8D99Nx+RcV8Wuk9W3MjtMhG30blyHGmmU7Gw5zxeDRNlTVb8Q"
  crossorigin="anonymous"
  data-site-key="YOUR_SITE_KEY"
></script>
```

That hash is for version 0.14.1. For another version, compute it from the file:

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
<input data-stephook="book-date" type="date" /> <button data-stephook="book-submit">Book</button>
```

Put the key on the control itself. [Markers](/sdk/markers/) lists what each kind of step can use.

Then tell StepHook which keys your pages have, so your product team can build on them. With Node:

```sh
npx stephook init
npx stephook link
npx stephook register
```

Commit the markers first: `init` stops when your repository has uncommitted changes. If your site isn't
kept in git, run `npx stephook init --allow-dirty`.

With no Node tooling, add each key by hand on the Elements page of the dashboard instead. Either
way, a journey can only use a key that is registered, and `data-stephook` stays the only thing
your page says about it.

## 4. Build the journey

Your product team builds the journey in the StepHook dashboard from those elements, gives it its
start page, and publishes it. Nothing about the journey goes into your pages.

If a journey offers WebMCP to agents and the browser has none yet, [Install](/get-started/install/)
shows the polyfill tag.

## 5. Run it on your page

The script sets `window.stephook`, and `stephook.tools()` lists the tools of the page you are on. To
try yours, add a button to the journey's start page for now:

```html
<button type="button" id="try-it">Try it</button>
<script>
  document.getElementById('try-it').addEventListener('click', async () => {
    const [tool] = await stephook.tools();
    console.log(await stephook.callTool(tool.name, { 'book-date': '2027-03-01' }));
  });
</script>
```

The page fills in and stops at your own confirm button, which only you press. The console shows
the answer, `waiting_for_confirmation`. That is what an agent or a chatbot gets too.

To watch the run, add this right after the script tag:

```html
<script>
  stephook.on('event', (event) => console.log(event.type, event));
</script>
```

You see `run_started`, then `confirm` when you press the button, then `run_ended`.
[Events](/sdk/events/) lists them all.

If your site has a chatbot, [give it the page's tools](/sdk/chatbot/) with the same two calls.
