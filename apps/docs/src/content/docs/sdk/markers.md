---
title: Markers
description: The two attributes you put on your elements, which element each kind of step can use, and what happens when one is missing.
sidebar:
  order: 2
---

import { Code } from '@astrojs/starlight/components';
import markerError from '../../../samples/marker-error.ts?raw';

A marker is an attribute you put on an element of your page. It is the one thing your team owns in
your code. The product team builds journeys on your markers in StepHook, the way a feature flag's
rule is built on the flag call in your code.

A step finds its element by marker and by nothing else. There is no lookup by role, by visible
text or by CSS selector, so a copy change or a translation never breaks a journey.

## The two attributes

```html
<input data-stephook="book-date" type="date" /> <button data-stephook="book-submit">Book</button>
```

`data-stephook` names a kind of thing. The name is the marker's key: 1 to 64 lowercase letters, digits and hyphens.
Write it as a plain string in your source, not one put together at run time, so a text search can
find it.

A key may repeat, as on the rows of a list. Give each row a `data-stephook-id` as well:

```html
<li data-stephook="service-row" data-stephook-id="haircut">…</li>
<li data-stephook="service-row" data-stephook-id="shave">…</li>
```

`data-stephook-id` is the public id of one item, such as the slug in its URL. Anyone can read
it. Never use an internal id or anything personal. It is not the value that goes into a field.

The id only has to be unique among the elements on the page with the same key. A row and the button in
it may share one:

```html
<li data-stephook="service" data-stephook-id="haircut">
  <button data-stephook="book" data-stephook-id="haircut">Book</button>
</li>
```

A step names a key. Where the key repeats, it also gives the element's `data-stephook-id`, as `value`:

```json
{ "id": "date", "fill": "book-date", "schema": { "type": "string", "format": "date" } }
```

```json
{ "id": "service", "click": { "key": "service-row", "value": "haircut" } }
```

## The old names

Up to version 0.8 of the SDK, `data-stephook` was `data-stephook-key` and `data-stephook-id` was
`data-stephook-value`. The old names still work, and a page may hold both, but a later release will
stop reading them. On an element that has an old name and its new one, the new one counts.

To move, raise `@stephook/sdk` to 0.9.0 or later, then rename the attributes in your code, and in any
test, style or script that looks for them. What they hold stays the same, and so do your journeys.
[`stephook check`](/cli/check/) lists each file that still has an old name.

## The element each kind of step can use

Put the key on the control itself, not on a wrapper around it.

| Step                 | The element with the key                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fill`               | An `input` that takes a value, a `textarea`, a `select`, or an element with `contenteditable`.                                                                         |
| `choose`             | A `select`, a group that holds radio buttons, checkboxes or options, or the radio buttons or checkboxes themselves, all with the same key.                             |
| `click`              | A `button`, a link with an `href`, a submit or plain button `input`, a checkbox, a radio button, a `summary`, or an element with the role of one of these or of a tab. |
| `confirm`            | The same as `click`. A dialog also counts when it holds a button with the key `<key>-approve`.                                                                         |
| `read` and `waitFor` | Any element.                                                                                                                                                           |

## When a marker is wrong

StepHook never uses another element in place of the one a step names. The step fails when, for
about 10 seconds, one of these is true:

- No element has the key, or none has the key with that id.
- The element is not of a kind the step can use.
- Two separate elements that a person can see have the key, and the step needs one. One may be a
  copy, such as in a review that a visitor wrote. An element inside another with the same key
  counts as one.

The run ends with the step error `not_found` or `not_operable`. A `step_error` event says what
was looked for and what was there:

<Code code={markerError} lang="ts" title="marker-error.ts" />

The event also has `stepKind`, the kind of the step.

`problem` is `missing`, `wrong_kind` or `repeated`, and `found` is the element that was there, such
as `<div>`, or how many. The event holds no text from your page and
nothing a person typed.

Markers inside a shadow root or an iframe are not found.
