---
title: When agents struggle
description: Learn which journeys are going worse than they did, where runs stop, what to change, and when StepHook emails you about it.
sidebar:
  order: 9
---

A journey that works on a good day is not the whole story. **Where agents struggle**, on the
Results page, shows which journeys are going worse than they used to, what kind of trouble it is,
and where in the journey it happens. Each sign of trouble comes with something to try.

Open a site, choose **Results**, and scroll to **Where agents struggle**.

## How to read the list

Each journey with runs in the period has one row, showing its **worst sign of trouble**:

- **Last 7 days** (or the period you chose): how often it happened, with the counts beside it,
  such as "25% (10 of 40)".
- **The 7 days before**: the same number for the same length of time straight before.
- **Change**: the difference between the two, in percentage points.

A journey is compared with itself, never with other journeys. A journey that always has some
declines is not news; a journey whose declines doubled is. The journey that got worse the most is
first. A journey with nothing earlier to compare is placed by how often the trouble happens now.

With fewer than 20 runs, you see counts only, such as "3 of 12 runs", and no change. A share of a
handful of runs says little.

**Who ran it** narrows the list to signed agents, agents that said so, likely agents or people.
That split is an estimate.

The numbers come from the same hourly count as the rest of Results, so they are about an hour
behind your site. A run that simply went quiet is counted as abandoned overnight.

## Open a journey

Choose **Open** on a row. You see:

- The definition of the sign of trouble, and its numbers now and before.
- A chart of it over time. A dashed line marks where most runs moved to another version, so you
  can see whether a change you published made it better or worse. A point with fewer than 20 runs
  is left out.
- **Where it happens**: the steps, with a count for each.
- **What to try**.
- **See the runs behind this**, when StepHook keeps traces for that kind of run. It takes you to
  the matching [runs that went wrong](/product-teams/results/#reading-a-failed-run).

Choose another **sign of trouble** to look at the same journey a different way, or a **version**
to look at one version's runs. The earlier numbers always cover every version, so a new version is
measured against how the journey did before it.

## Alerts

You don't have to keep looking. Once a day StepHook checks every journey, and emails the
organization's admins and editors when one has left its usual range. You get **one email when it
starts** and **one when it is over**, and none in between.

### When an alert opens

StepHook looks at a journey's last full day and compares it with the same journey over the 14 days
before. An alert opens for a sign of trouble when all of these are true:

- The day had **at least 30 runs**.
- The 14 days before had **at least 100 runs**, so there is a usual level to compare with.
- The day's level is **at least twice** the usual level.
- The day's level is **at least 10 percentage points above** the usual level.

For example, a journey that usually has errors in 2% of runs and had them in 40% of 50 runs
yesterday opens an alert. A journey that went from 1% to 3% does not, and neither does a journey
with 12 runs yesterday, whatever happened in them.

Days are counted in UTC. The check runs once a day, in the early morning UTC, so an alert tells
you about a day that has ended. It is not a live warning.

The rule is the same for every site and every journey. It covers the first seven
[signs of trouble](#the-signs-of-trouble): errors, loops, abandonment, declined, off-path, wrong
outcome and workaround. Runs of every kind count together, except test runs.

### What the email says

- The journey, the site and the sign of trouble, with its definition.
- The day's number against the usual one, with the counts, such as "40% of runs (20 of 50)"
  against "2% of runs (14 of 700)".
- Where most of it happened, when the sign of trouble points to a step.
- Whether most runs moved to another version just before. That tells you when it started. It is
  not proof that the version caused it.
- A link to the site's Results.

### While an alert is open

Each journey has at most one open alert for each sign of trouble. More bad days send nothing more.
The alert keeps being measured against the usual level from before it opened, so a bad week does
not become the new normal.

On the Results page, **Alerts** lists what is open: the count on the day it opened, the usual
level, the count on the last day checked, the place and the version change. In the journey list,
a journey with an open alert is marked **Alert open**.

### When an alert closes

- **Back in its usual range.** After two days in a row that had enough runs and were back in
  range, the alert closes and you get the second email.
- **Too few runs to tell.** If the journey has fewer than 30 runs a day for 14 days, the alert
  closes and the email says so.
- **Alerts were turned off.** The alert closes with no email.

Closed alerts stay under **Closed in the last 30 days**.

### Turn alerts off

- **For a whole site:** an admin opens **Settings** and chooses **Turn alerts off** under
  **Alerts**. Nothing is checked for that site until an admin turns them on again. Results still
  show where agents struggle.
- **For yourself:** alert emails are notices. To stop every notice sent to you, see
  [Email from StepHook](/product-teams/email/#turn-notices-off).

There is no setting for the numbers in the rule, and none for one journey or one sign of trouble.

## The signs of trouble

These are the definitions StepHook uses, word for word.

### Errors

Runs that failed: a step could not be done on the page, so the run stopped with an error. Counted
out of all runs. It points to the step and the [kind of error](/product-teams/results/#not_found).

**What to try.** Open the step it names. An element that was not found usually means the marker is
missing on that page or the page changed: ask a developer to put the marker back.

### Loops

Runs in which the site refused a value at the same step more than twice, and runs that started the
journey again, more than twice in one visit to a page with none of the earlier tries completed.
Fewer tries are a normal correction and are not counted. Counted out of all runs. It points to the
step. A run is counted once, at the first step where it happened.

A run that started the journey again is shown at the step where the try before it stopped: that
step is what sent the agent back to the beginning. Starting again is counted only for pages on
`@stephook/sdk` 0.4.0 or later, which is the first to say which runs belong to one visit to a page.

**What to try.** The agent keeps sending a value the page will not take. Say what the field accepts
in the action's description, or give the argument a stricter type or a list of choices, so the
first try is right. Where the agent started again, open the failed runs at that step to see what
stopped the tries before.

### Abandonment

Runs that stopped part way with no error and no decline: the page was left, or nothing more
happened before the run went quiet. Counted out of all runs. It points to the step where the run
stopped, and says whether the run was left unfinished or only went quiet.

**What to try.** Look at the step where most runs stop. A wait that never ends points to the page
the journey waits for. A step that asks for something the agent does not have points to a missing
argument.

### Declined

Runs that ended because the person said no at a confirmation. Counted out of all runs. It points
to the confirmation step and its level.

**What to try.** People are surprised by what they are asked to approve. Make the action's
description say what will be asked and when, and check that the confirmation sits where a person
expects it.

### Off-path

Things done at a step while the run was at another step, per run. This is a number of events for
each run, not a share of runs, so it can be more than one. It points to the step.

**What to try.** The page is being used in an order the journey does not describe. If the order
people really use is different, change the steps to match it or add a branch.

### Wrong outcome

Runs that completed every step and then did not meet the goal: the goal was checked and failed.
Counted out of all runs. It has no one place.

**What to try.** The steps pass but the result is not what the journey is for. Check that the goal
still describes success on the page, and that the last step submits what the earlier steps filled.

### Workaround

Runs that met the goal without completing the steps. Often the person finished by hand after the
agent stopped. That is not a failure of the person: it shows where the journey let them down.
Counted out of all runs. It has no one place.

**What to try.** Compare with errors and abandonment on the same journey: the step where runs stop
is where people take over. Fix that step, or add the path people take as a branch.

### Partial fills

Runs started from a link that left an argument out or sent one the journey could not use, out of
all runs started from a link. It points to the argument, and whether it was missing or not usable.

**What to try.** Agents are building the link wrongly. Make the argument names and descriptions
clearer, and check what your [brief](/product-teams/write-a-brief/) and `llms.txt` tell agents to
send.

### Missing journeys

Links that named a journey the site does not have, or has turned off. A count for the whole site:
there is nothing to divide it by. It lists the names asked for most.

**What to try.** Agents are asking for something you do not offer under that name. If it is a real
need, build the journey or turn it back on. If it is an old name, fix the place that still links
to it.

## What it does not do

- It does not change anything for you. Every suggestion is for a person to weigh.
- It does not record what anyone typed or saw. The signs are worked out from which steps ran and
  how each run ended.
- An alert is not a live warning, and not every failed run sends one. A quiet journey, with fewer
  than 30 runs in a day, never opens an alert: look at its rows in the list instead.
