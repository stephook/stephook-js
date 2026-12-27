---
title: Links to a journey
description: How a link opens a page with a journey's values filled in, why it never gets past a confirmation, and what the part after the # does and does not protect.
sidebar:
  order: 7
---

A link is the way in to a journey for an agent that can only open a web page. The agent writes a link
to your page, with the journey's values after the `#`. The user opens it and sees your real page, filled
in. They review it and press your own button.

Nothing else is needed: no WebMCP, no browser support, no route of your own. Your team adds
markers, and your product team decides in StepHook which journeys are offered by link.

## What a link looks like

```text
https://shop.example/book#sh.journey=book-table&sh.date=2027-03-01&sh.guests=4
```

- `sh.journey` is the journey's id.
- Every other `sh.` name is one of the journey's arguments: the id of a `fill` or `choose` step.
- `sh.via` is optional. An agent can put its own name there. It is recorded as what the agent says
  of itself, and nothing checks it.

On a site that routes with `#`, the link carries the same names after the route:

```text
https://shop.example/#/book?sh.journey=book-table&sh.date=2027-03-01&sh.guests=4
```

The SDK reads both shapes on every site, wherever the `sh.` names are after the `#`. A journey says
which page it starts on with `start`, such as `/book`. On a site that routes with `#`, `start` is
matched against the route inside the hash.

Values use standard URL encoding. Write a space as `%20`. Some chat apps cut a link at `(`, `)` or
`'`, so write those as `%28`, `%29` and `%27`.

## What a link can and cannot do

- **A link never submits.** It does the journey's steps as far as the first `confirm` and stops
  there, for good. This holds even when settings say that confirmation is not required. Only the
  user presses your button.
- **A link presses only links to another page of your site.** A `click` step on an `<a href>` with
  your page's origin, outside a form, is done for the user. Any other button, such as Review, Next
  or Search, may change something, so the link stops there as it does at a confirmation: the user
  presses it, and the run goes on as they use the page. A link from another site can't press your
  buttons. Values for fields after that button are left for the user.
- **A journey that changes something needs a `confirm` to be offered by link.** Validation rejects
  one without it, and the SDK leaves such a link alone. A journey that changes nothing, such as a
  search or a price check, needs no confirmation; the link still stops at its first button.
- **A link never fills a password, a payment detail or a one-time code.** The SDK tells these
  fields from your page: `type="password"`, `autocomplete` values that start with `cc-` or are
  `current-password`, `new-password` or `one-time-code`, and a `name` or `id` such as
  `card_number`, `cvv`, `iban` or `sort_code`. A value for such a field is dropped, and
  the user types it. Passwords, payment details and one-time codes should never be put in a link.
- **A link never replaces what your page knows,** unless the journey says it may. A value for a field
  that takes a [variable](/sdk/variables/) of your page is left out, also when your page has none.
- **A link runs only on the page the journey starts on,** and only in your own page: a page inside
  another site's frame reads no link.

## A link can come from anyone

Anyone can write a link to your page: an agent the user trusts, or someone who wants the user to
press your button with their values in the form. The link can't press it for them, but it can fill
in a payee, an amount or a delivery address and count on a quick glance.

- A journey that moves money or changes an account should use a `confirm` with `level: 'passkey'`
  or `'out-of-band'`, so a glance is not enough. Validation warns when a `pay.` or `account`
  journey offered by link has only an `ask` confirmation.
- Don't take a payee, a bank account or a delivery address from a link. Let the user pick it on the
  page.

## Values that are missing or wrong

A link fills every value that is right and leaves the rest to the user.

- A value the journey doesn't take, such as a date in the wrong form, is dropped.
- A name the journey has no argument for is ignored.
- At a field with no value, the link waits. Once the user fills it, the link goes on with the next
  step.

This is different from a call from code or a WebMCP tool, where one wrong argument stops the call
before anything is touched. A link has nobody to answer to: the user is already looking at the
page.

## Ids from a catalog

A link never finds an item by the words the page shows. When a journey lets an agent pick one of
your items, such as a service or a product, the link carries the item's public id.

- A catalog names a page of your site that lists the items, and the `data-stephook` its rows
  carry. Each row has its public id in `data-stephook-id`. An agent reads the ids there.
- The `choose` step names the catalog with `from`. On the page the journey runs on, each option of
  that control has the same public id in `data-stephook-id`.
- The link's value is the id: `sh.service=haircut`. The option with that id is picked. Its text
  and its form value are not looked at.
- If no option has the id, nothing is picked. The link waits at that step, the user chooses, and
  the link goes on. A `partial_fill` event lists the argument under `invalid`.

Use an id that is already public, such as the slug in the item's address. Never an internal id.

## What happens to the address bar

The SDK reads the link as soon as it loads, and takes the `sh.` names out of the address bar with
`history.replaceState`. It keeps the rest of the hash, such as an anchor or a route, and the
history entry's state, which routers use. So a reload doesn't run the link again, and a copied
address no longer holds the values.

On a site that routes with `#`, the SDK has to load before the router starts, so it reads the hash
first. Import the SDK before your router. This is tested with Vue Router's hash mode, React
Router's `HashRouter` and Angular's hash location.

## Journeys across pages

When a link's journey crosses a page load before its first `confirm`, the values for the later
pages cross with the run, in the tab's `sessionStorage`. See
[Journeys across pages](/sdk/pages/#what-is-kept).

- They are removed when the link is done, which is at the first `confirm`, and when the run ends,
  however it ends.
- They are never sent anywhere.
- A value is not kept when its argument's schema has `format: "password"` or `writeOnly: true`, or
  when its field is on the page and takes a secret. A field on a later page is only known to take a
  secret once that page shows it. So mark such an argument in its schema, or better, leave it out
  of what agents are told to send.

## What the `#` protects, and what it doesn't

The part of an address after the `#` is not sent to a server. So a link's values:

- **Are not in your server's logs,** nor in those of anything between the browser and your server.
- **Are not in the `Referer` header** that other sites get.

They are still:

- **In the browser's history,** from the moment the link is opened until the SDK has removed them
  from the entry, and in the history of the chat or page the link was opened from.
- **Visible to the agent that wrote the link,** and to the chat it wrote it in.
- **Readable by other scripts on your page,** such as analytics, if they run before the SDK does.

So a link is right for what the user would type into the form anyway, and wrong for a secret.

## Events

Every event below has the journey's id, except `unknown_journey`. None holds a value or the link
itself. The [events reference](/reference/events/) lists every field. With `debug` on, a link
that does nothing, `link_ignored` or `unknown_journey`, also says why on the console.

| Event             | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `partial_fill`    | A link started to fill the page. `missing`, `invalid` and `ignored` each list argument names: required ones the link left out, ones whose value the journey doesn't take, and ones no link may fill: a secret, or a field your page fills in. `unknown` is a count of names the journey has no argument for. `via` is the link's `sh.via`. It is raised again when a later page has a secret field (`ignored`), or when no option has the id a link gave (`invalid`). |
| `link_performed`  | The link is done. `status` is `waiting_for_confirmation` when it stopped at a `confirm`, or how the run ended.                                                                                                                                                                                                                                                                                                                                                        |
| `link_ignored`    | A link was left alone. `reason` says why: see below.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `unknown_journey` | No journey with the id the link named was registered within 10 seconds. `name` is that id if it could be a journey's, or `invalid`.                                                                                                                                                                                                                                                                                                                                   |

The run itself is recorded as any other, with `channel: 'url'`.

| `reason`      | Why the link was left alone                                                 |
| ------------- | --------------------------------------------------------------------------- |
| `not_ready`   | The journey is registered but was not ready within 10 seconds.              |
| `turned_off`  | The journey, or every journey, is turned off or stopped by a kill switch.   |
| `not_exposed` | The journey is not offered by link.                                         |
| `wrong_page`  | The journey starts on another page.                                         |
| `no_confirm`  | The journey changes something and has no `confirm`.                         |
| `framed`      | The page is inside another site's frame. The address bar is left as it was. |
