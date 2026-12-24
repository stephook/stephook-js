---
title: Elements
description: See the parts of your site an agent can use, find which journeys use each one, and add one by hand.
sidebar:
  order: 3
---

An element is a part of your site that an agent can use, such as a field, a button or a row in a
list. Your developers mark each one in the site's code with a key. You build journeys from the
elements they have marked.

Open a site and choose **Elements**.

![The Elements page: each element with where it was found, the journeys that use it and a button to copy its attribute](../../../assets/dashboard/elements.png)

## How elements get here

Your developers mark an element with one attribute, and a repeating one with two:

```html
<input data-stephook-key="promo-code" />

<li data-stephook-key="plan" data-stephook-value="family">…</li>
```

Then they run `npx stephook register` in the site's repository, usually on every build. It finds
every key in the code and reports the list to StepHook. Nothing else about the code is sent: only
the keys, whether each repeats, and the files each was found in.

A report never removes anything. An element that is missing from the latest report stays in your
list, marked **Not in the last report**, so a journey that uses it does not lose it
without you knowing.

## What the page shows

Each element is a row:

- **Element**: the key, and the label and note your team gave it.
- **In the code**: whether the last report found it, and the files it was found in.
- **Used by**: the journeys and catalogs in your draft that use it, and which of them are live.
- **For your developers**: **Copy attribute** copies what to put on the element. Hover over it to
  see the attribute.

Search by key or label to find one. **Show** narrows the list to the elements that need
attention, or to those nothing uses yet.

## When a live journey uses a missing element

If a journey that is live uses an element the last report did not find, the page says so at the
top and on the element. An agent that reaches that step will probably stop there.

Either ask a developer to put the marker back, or change the journey so it no longer uses the
element and publish again.

## Add an element by hand

An editor or an admin can add a key before the developers have marked it, for example to start a
journey while the site's change is in review.

1. Choose **Add element** at the top of the page, and enter the key. Use lowercase letters, digits and hyphens.
2. Turn on **It repeats, one per row** if it marks the rows of a list.
3. Choose **Add element**. Then choose **Copy attribute** on its row and send it to your
   developers.

The element shows **Added by hand, not yet in a report** until a report finds the same key.

## Edit or remove

**Edit** (the pencil on the element's row) changes the label, the note and whether the element repeats. A key cannot be renamed,
because the site's code carries it: add the new key and remove the old one.

**Remove** (the bin) takes the element off this list, after you confirm. Journeys that use it keep the key, and the next report
adds it again if it is still in the code.

A site holds up to 2,000 elements.

## Variables

Below the elements is a list of **variables**: what your site already knows, such as the signed-in
customer's phone number. A journey can [fill a field in with
one](/product-teams/build-a-journey/#let-your-site-fill-a-field-in). StepHook has the names, never
the values.

They get here the same way. A developer [sets one in the site's code](/sdk/variables/), and
`npx stephook register` reports its name and the files it was found in. A report never removes one.

To ask for a value your journeys need, choose **Add variable**, give it a name such as
`customerName`, and send your developers the line that **Copy call** copies.

If a live journey uses a variable that the last report did not find, the list says so. The journey
still works, but customers may be filling that field in themselves.

A site holds up to 200 variables.

## Who can do what

| Role                   | Can                                                              |
| ---------------------- | ---------------------------------------------------------------- |
| Viewer                 | See elements and variables, and copy what developers need        |
| Editor, admin          | Also add, edit and remove elements, and add and remove variables |
| Site token, `register` | Send the developers' report from CI                              |
