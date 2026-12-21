---
title: Your site at a glance
description: The site's Overview page shows its state, what it holds, where it runs, and what to do next.
sidebar:
  order: 2
---

Choose a site and you land on its **Overview**. It shows everything the site holds on one page, so
you never have to open five pages to find out.

## The state

The line under the site's name says where it stands:

| State             | What it means                                        |
| ----------------- | ---------------------------------------------------- |
| Not published yet | Agents can't use anything on this site.              |
| Live              | Agents can use the journeys of the release it names. |
| Paused            | The published settings pause every journey.          |
| Killed            | Someone switched the whole site off.                 |

## What to do next

Until the first publish, the page lists the steps that are left:

1. A developer installs the SDK and marks the elements an agent will use.
2. The developer runs `stephook register`, which lists those elements in the dashboard.
3. You build the first journey from them, with its action name and description.
4. An admin adds the website's host, under **Site settings**.
5. You publish. Publishing comes with the **Releases** page; until then, journeys stay drafts.

The page keeps up with the site: a step that is done goes away. Choose **Show finished steps** to see
it again.

## Journeys a coding agent drafted

If a coding agent drafted journeys for you, the page says so until the first publish, and the third
step changes: read each journey, then switch on the ones you want. A new journey from a coding agent
stays off until a person switches it on.

## What the site holds

- **Journeys**, each with its state and who drafted or last changed it.
- **Elements** your developers registered.
- **Catalogs** and **briefs**.

Each list shows the first few, and you can show the rest there. Choose a name, or **Open**, to go to
its own page.

## Where it runs

The hosts the site key works on, and the site key itself, ready to copy.

## How it is doing

Once your journeys have runs, the page shows the last 7 days: how many runs there were, how many met
their goal, and how many failed. [Results](/product-teams/results/) has the rest.
