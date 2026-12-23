---
title: Intents
description: The fixed list of what a journey can be for, such as booking an appointment or checking a quote.
sidebar:
  order: 2
---

<!-- Generated from the intent list by scripts/build-intents.mjs. Do not edit this page by hand. -->

Every journey has one intent: what the task is, whatever the site calls it. Your product team picks it
in the dashboard, under **What it does**. Results are grouped by it, and it decides what a link may do.

An intent is a verb and an object, such as `create.appointment`. Some objects have narrower kinds, which
come third, as in `cancel.subscription.software`.

The list only grows. An intent is never renamed or removed, so results keep their meaning.

## Verbs

| Verb      | What it means                                                   | Changes something |
| --------- | --------------------------------------------------------------- | ----------------- |
| `search`  | Find things that match criteria                                 | No                |
| `view`    | Return the details of a thing                                   | No                |
| `check`   | Answer a question now: availability, status, price, eligibility | No                |
| `add`     | Put an item into a cart or list                                 | Yes               |
| `remove`  | Take an item out                                                | Yes               |
| `create`  | Make a new record that takes effect                             | Yes               |
| `change`  | Alter an existing record                                        | Yes               |
| `cancel`  | End or delete an existing record                                | Yes               |
| `request` | Ask the business to respond later                               | Yes               |
| `pay`     | Move money                                                      | Yes               |
| `sign_in` | Authenticate                                                    | Yes               |

A journey whose verb changes something needs a `confirm` step before it can be offered by
[link](/sdk/links/#what-a-link-can-and-cannot-do).

## Objects

| Object         | What it is                                                   | Intents                                                                                                                         | Kinds                    |
| -------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `product`      | Something sold, including a menu dish                        | `search.product`, `view.product`, `check.product`                                                                               | None                     |
| `cart`         | A basket before purchase                                     | `view.cart`, `add.cart`, `remove.cart`, `change.cart`                                                                           | None                     |
| `list`         | Wishlist, favourites, comparison                             | `view.list`, `add.list`, `remove.list`                                                                                          | None                     |
| `order`        | A purchase                                                   | `view.order`, `check.order`, `create.order`, `change.order`, `cancel.order`, `pay.order`                                        | None                     |
| `return`       | Sending a purchase back                                      | `check.return`, `create.return`, `cancel.return`                                                                                | None                     |
| `reservation`  | A place or seat for a time: table, room, flight, ticket      | `search.reservation`, `view.reservation`, `check.reservation`, `create.reservation`, `change.reservation`, `cancel.reservation` | None                     |
| `appointment`  | Time with a person                                           | `search.appointment`, `view.appointment`, `check.appointment`, `create.appointment`, `change.appointment`, `cancel.appointment` | None                     |
| `account`      | The customer’s login and profile                             | `view.account`, `create.account`, `change.account`, `cancel.account`, `sign_in.account`                                         | None                     |
| `subscription` | A plan or newsletter                                         | `view.subscription`, `create.subscription`, `change.subscription`, `cancel.subscription`                                        | `software`, `consumable` |
| `quote`        | A price for the customer’s circumstances                     | `check.quote`, `request.quote`                                                                                                  | None                     |
| `enquiry`      | A message, support case or demo request                      | `check.enquiry`, `request.enquiry`                                                                                              | None                     |
| `application`  | Something to be approved: loan, job, policy                  | `check.application`, `create.application`, `change.application`, `cancel.application`                                           | None                     |
| `content`      | Articles, help, documentation                                | `search.content`, `view.content`                                                                                                | None                     |
| `location`     | A branch, store or practice                                  | `search.location`, `view.location`                                                                                              | None                     |
| `record`       | Something the customer owns inside an app: project, document | `search.record`, `view.record`, `create.record`, `change.record`, `cancel.record`                                               | None                     |

## When nothing fits

Use the verb with `other`, such as `create.other`. Each verb has one, and it takes no kinds.

## In code

`@stephook/protocol` exports the list as `intents`, with `parseIntent` to split one into its parts and
`intentWrites` to ask whether it changes something. The journey format refuses an intent that isn't on
the list.
