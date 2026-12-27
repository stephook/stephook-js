---
title: Register your markers
description: Tell StepHook which data-stephook markers your code has, so journeys can use them.
sidebar:
  order: 3
---

Your product team builds journeys in the dashboard from your site's elements: the
`data-stephook` markers in your code. Registering them puts them on the dashboard's Elements
page.

```sh
npx stephook register
```

The CLI searches your project's files for `data-stephook` and reports the keys to the site in
`stephook.config.ts`. It prints the keys that are new, how many StepHook already knew, and the keys
StepHook knew that are no longer in your code. StepHook keeps those until someone removes them on
the Elements page, because a journey may still use them.

`stephook link` does this for you the first time, if you have [drafts](/cli/drafts/). Run it from your
terminal after you add a marker, and in CI on your main branch, so the list stays
current.

## What it sends

For each key: the key, whether an element with it also carries `data-stephook-id` (one element
per row of a list), and the paths of the files it is in, relative to your repository's root (at
most 20 per key).

For each [variable](/sdk/variables/) your code gives `stephook.init`: its name and the
files, the same way. Never what it is set to.

Nothing else: no file contents, no marker values, no absolute paths and no repository address.

To see what would be sent without sending it:

```sh
npx stephook register --dry-run
```

`--dry-run` needs no sign-in and makes no network request.

## How the search works

It is a plain text search, so it works the same in HTML, JSX, Vue, Svelte, Astro, ERB or any
other template. It reads the files git would track, so your `.gitignore` applies, and it skips
`node_modules` and build output such as `dist`, `build` and `.next`.

It finds a key only when it is written out in full, in markup or in a script that sets it:

```html
<button data-stephook="book-submit">Book</button>
```

In a script, `button.dataset.stephook = 'book-submit'` and
`button.setAttribute('data-stephook', 'book-submit')` count too. So does a key your code picks,
when each one is written out: `field.dataset.stephook = isTyre ? 'tyre-size' : 'mileage'`.

A key built at run time, such as ``data-stephook={`row-${id}`}``, can't be found. Neither can
an attribute a helper builds from another name, such as Rails' `data: { stephook: … }`: write
the attribute name in full. Write a key the same way everywhere, and let a row's
`data-stephook-id` vary instead.

A variable is found the same way: `variables: { phone: … }` in a call of `stephook.init` counts, or in a
constant of the same file. One that is imported from another file, and a name that is built
at run time or passed through a helper of your own doesn't.

## In CI

Use a site token with the `register` or `publish` scope as `STEPHOOK_TOKEN` (see
[In CI](/cli/sign-in/#in-ci)):

```yaml
- run: npx stephook register
  if: github.ref == 'refs/heads/main'
  env:
    STEPHOOK_TOKEN: ${{ secrets.STEPHOOK_TOKEN }}
```

A report never removes an element and never touches the labels and notes your product team wrote.
