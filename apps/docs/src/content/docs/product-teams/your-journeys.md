---
title: Your journeys
description: See every journey on your site, which are live, which have changes waiting, and which are switched off or killed.
sidebar:
  order: 5
---

The **Journeys** page answers one question: what can agents do on your site right now? It lists
every journey your team built, in the draft and in what is published, with where each one stands.
The list is what your team wrote in StepHook. Nothing is read from your site's pages.

Open a site and choose **Journeys**.

![The Journeys page: three live journeys with their action names, ways in, runs and share of goals met](../../../assets/dashboard/journeys.png)

## What each row shows

- **Journey**: its title and ID. Choose the title to open the journey.
- **State**: where it stands for agents. See the next section. **Alert open** under it means the journey
  has left its usual range: see [Alerts](/product-teams/when-agents-struggle/#alerts).
- **Action name**: the name agents see.
- **What it does**: the kind of task, such as "Check quote". A kind StepHook doesn't know is
  marked "not a known kind"; **Check** reports it.
- **Ways in**: how agents reach it: Link or WebMCP. "None" means it is observed only.
- **Runs, 7 days**, **Goal met** and **Last run**: how it went over the last week. **Goal met**
  is the share of runs whose goal was met, the same definition as on Results. See
  [Reading your results](/product-teams/results/).
- **Last changed**: when, and by whom.

Search by name, ID or what it does, and filter by state.

## States

| State              | What it means for agents                                                  |
| ------------------ | ------------------------------------------------------------------------- |
| Live               | They can use it. The draft is the same as what is published.              |
| Changed since live | They use the published version. Your changes go live when you publish.    |
| Draft only         | Not published yet. They can't use it.                                     |
| Switched off       | Published, but its settings switch it off. They can't use it.             |
| Killed             | A kill switched it off. They can't use it until someone turns it back on. |

A killed journey is shown in red with its own icon, and comes first in the state filter. When the whole
site is killed or paused, the page says so above the list.

A journey your developer's coding agent saved through the StepHook MCP is marked **Drafted by a
coding agent** until someone on your team edits it. A coding agent can only add drafts. It can't
publish, delete, or change anything already published. A journey it adds or changes is switched off, so it is
also marked **Off**: it goes live switched off until someone turns it on in its
[settings](/product-teams/journey-settings/).

A journey you deleted from the draft stays in the list as **Changed since live**, marked "Taken out
of the draft", until the next publish removes it from your site.

## A journey's overview

Open a journey to see its **Overview**:

- What agents are told: the action name, the action description and the ways in.
- What it takes: each value an agent passes, its type, and whether it is needed.
- Its steps in order, with the element each one uses. Steps inside a branch are indented under the
  element that picks them.
- The elements it uses. If a step can't find its element, give these keys to a developer.

Choose **Edit** to change the journey. See [Build a journey](/product-teams/build-a-journey/).

## A journey's diagram

Choose **Diagram** to see the journey as a picture: its start, each step in order, and its goal. A
branch fans out into its cases, one for each element it waits for, and the cases join again at the
next step. Confirmation steps have a thick border and say "Stops here for the person": an agent
waits there for the account holder, and a link stops at the first one.

![A journey's diagram, with how many runs reached each step and the step where most ended](../../../assets/dashboard/diagram.png)

Select a step, or press Enter on it, to see its fields: the element, the value it fills or reads,
its type and options, its level, whether it is required, and its longest wait. The diagram is
read-only. Change the journey on the **Edit** tab.

Use the arrow keys to move from step to step. Below the diagram, **The steps as a list** shows the
same steps as a numbered list, with each branch's cases nested under it.

Choose **Draft** or **Live** to see either version. Steps that differ from the other version are
marked **New** or **Changed**, and a line above the diagram counts them. A journey that is not
published yet has no live version, and one taken out of the draft has only its live version.

Above the diagram, **Results** chooses the environment, the period, the version and the channel. Each
step then shows how many runs reached it, and the step where most runs ended stands out.

A step marked **Alert** has an open alert. Select the step to read the alert and to go to it on the
Results page. See [Alerts](/product-teams/when-agents-struggle/#alerts). To see single runs, choose
**See the runs that went wrong here** on a step where runs ended. The Results page opens with only
those runs. See [Reading a failed run](/product-teams/results/#reading-a-failed-run).

To switch a journey off, choose its ways in, or say which confirmations a run must pass, use the
**Settings** tab. See [Journey settings](/product-teams/journey-settings/). To stop one within about a
minute, without a publish, use its [kill switch](/product-teams/publish/#stop-an-action-or-everything).

## Catalogs

Below the journeys, **Catalogs** lists each catalog: its ID, the page it reads, and the element
its rows carry. You change catalogs on the **Catalogs** page; see
[Build a journey](/product-teams/build-a-journey/#catalogs).

## When the site has no journeys

The page offers **Start a new journey**, the same as **New journey** at the top of the page. If your developers have not registered any
[elements](/product-teams/elements/) yet, it also points to how they do that, because every step of a
journey is an element.
