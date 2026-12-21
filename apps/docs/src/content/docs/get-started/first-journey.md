---
title: Your first journey
description: Install the SDK in a project that has a build step, mark two elements, link your site, and open a journey by a link. About ten minutes.
draft: true
sidebar:
  order: 3
---

This takes about ten minutes. You need a project with a `package.json` and a page you can edit. If
your site has no build step, follow [Quickstart with a script tag](/get-started/script-tag/) instead.

## 1. Set up the project

```sh
npx stephook init
```

It installs `@stephook/sdk` with your package manager, writes `stephook.config.ts`, and prints the two
lines that start the SDK for your framework. Add them to your entry file:

```text
import { stephook } from '@stephook/sdk/browser';
stephook.init({ siteKey: 'YOUR_SITE_KEY' });
```

## 2. Mark your elements

Put `data-stephook-key` on the controls a task uses. Put it on the control itself, not on a wrapper:

```html
<input data-stephook-key="book-date" type="date" />
<button data-stephook-key="book-submit">Book</button>
```

A key is 1 to 64 lowercase letters, digits and hyphens. [Markers](/sdk/markers/) lists the element each
kind of step can use. Then ask StepHook what you have marked:

```sh
npx stephook register
```

It reports the keys it finds in your files, such as `Searched 5 files in .: 2 marker keys.`

## 3. Get a site key and link your site

```sh
npx stephook login
npx stephook link
```

`login` opens StepHook in your browser, where you sign in or sign up for the free tier and approve the
device. It then asks for a name for your first site and the host it runs on, and prints the site key.
`link` writes the key into `stephook.config.ts`. A site key is public, so it is safe in your pages.
[Sign in, link and pull](/cli/sign-in/) has the detail.

Put the same key in the `stephook.init` call from step 1, or read it from the config the way your
framework reads settings.

## 4. Build the journey in StepHook

In the StepHook dashboard, open your site, pick the elements you registered, and string them into steps:
fill the date, click Book, and add a `confirm` step on the control the user presses. Save and publish
it. Nothing is added to your repository. The journey has an id, such as `book-table`, and the page it
starts on.

## 5. Open it by a link

Write the journey's id and its values after the `#`:

```text
https://shop.example/book#sh.journey=book-table&sh.book-date=2027-03-01
```

Open it in a browser. The SDK fills your real page as far as the first `confirm`, then stops. Only the
user presses your button. [Links to a journey](/sdk/links/) says what a link can and cannot do.

Now give the same link to the agent you use, and ask it to open the page. Then
[check that it works](/get-started/verify/).

## If something is off

```sh
npx stephook doctor
```

prints a line for each part: your versions, the SDK, the config and its site key, whether you are
signed in, and the pulled file. A `▲` is something you may still need. A `✖` is broken.
