---
title: Reading your results
description: Learn how each journey's runs went, version by version, and what a change you published did.
sidebar:
  order: 8
---

Results are the feedback half of StepHook. After you publish, they show whether runs of a journey
get further or less far than before. Every number is tied to the version that produced it, because
the point is to learn what a change did.

Open a site and choose **Results**.

![The Results page: runs of three journeys with the share completed, declined, abandoned, failed and with the goal met](../../../assets/dashboard/results.png)

## How fresh the numbers are

Results count runs that have ended. StepHook adds them up every hour, at about ten minutes past, so
the numbers are about an hour behind your site. Each page says when it was last refreshed. Runs
your tests perform are never counted.

## The Results page

For the environment and period you choose (the last 24 hours, 7 days or 30 days), each journey has
one row:

- **Runs**: how many runs started in the period.
- **Completed**, **Declined**, **Abandoned**, **Failed**: how each run ended. A run is declined
  when the account holder said no at a confirmation, abandoned when nothing happened for too long,
  and failed when a step could not be done.
- **Goal met**: the run reached the journey's goal, however it got there.
- **Completed, goal met**: the run went through every step and then reached the goal.
- **Median time**: how long the middle run took. It is an estimate, worked out from ranges of time
  rather than from each run.
- **Last run**: the hour the newest run started.

Path and goal are separate facts, so StepHook never shows one "success rate". A run can complete
without meeting the goal, for example when the site refused the final submission, and it can meet
the goal without completing, for example when someone finished the task another way.

With fewer than 20 runs, a share is shown as a count, such as "3 of 12", because a percentage of a
handful of runs says little. A percentage always has its count beside it.

Choose **Way in** to see only runs that came one way:

| Way in               | What it means                                                                        |
| -------------------- | ------------------------------------------------------------------------------------ |
| Link                 | An agent opened a link to the journey.                                               |
| WebMCP               | An agent called the journey's action through WebMCP.                                 |
| On the page          | Someone used the page itself: a person, or an agent that uses the page as people do. |
| Your site's own code | Code on your site performed the journey, such as your own assistant.                 |

The **Journeys** page shows each journey's runs and completion over the last 7 days, and when it
last ran.

## A journey's results

Choose a journey's name, or open the journey and choose **Results**. The chart shows its runs over
time, by the hour for 24 hours and by the day (in UTC) for 7 or 30 days.

- **Split by version** draws a line for each version. A version is the content that was published,
  so a dashed line on the chart marks the hour most runs moved to another version.
- **Split by way in** draws a line for each way in.
- **Show** switches the chart between runs and the share of runs that completed, met the goal, or
  both. A point with fewer than 20 runs is left out of a share.

Hover over the chart, or focus it and use the arrow keys, to read each point. **Show as a table**
gives the same numbers as a table.

Below the chart, the newest version is compared with the one before it: runs, completion, goal met
and median time, over the whole period. Different times of day or week can explain part of a
difference, so give a new version enough runs before you judge it.

### Rollbacks

A [rollback](/product-teams/publish/#go-back-to-an-earlier-version) publishes earlier content again. Runs after a rollback carry that content's version, so
they count towards the version it restored, and the chart marks the change as "Back to" that
version.

## Which agents run your journeys

The Results page shows, under **Which agents run your journeys**, how many runs agents did and how
far they got. A journey's **Results** tab shows the same for that journey. Every number here is an
estimate: telling an agent from a person is a judgement the SDK makes, and StepHook can't recognise
every agent.

- **Agents**: every run counted as an agent's. The rows below it add up to it.
- **Says it is …**: runs whose agent said it was one, by the name it gave. The name is the agent's
  own word, and nobody checks it. StepHook matches it to a short list: ChatGPT, Claude, Copilot,
  Gemini, Manus, Mistral and Perplexity. Any other name is counted as **another agent**, and its
  text never appears in your results. An agent that calls an action through WebMCP often gives no
  name.
- **Unrecognised, likely an agent**: runs that behaved like an agent's and didn't say which.
- **Known only by the way in**: runs with no judgement that came in by a link, WebMCP or your
  site's own code.
- **People**: runs the SDK judged to be a person's.
- **On the page, not told apart**: runs on the page with no judgement. They could be people or
  agents.

A row appears only when it has runs. **Completed** and **Goal met** are shares of that row's runs.

Below it, the Results page lists **How much of each journey agents do**. A journey's tab charts the
share of its runs that agents did over time, with a line for each version, and gives each version's
share for the whole period. A point with fewer than 20 runs is left out.

## Agents and people on the goal

A journey's **Results** tab compares, under **Agents and people on the goal**, how often agents and
people met the journey's goal and how long it took. Every number here is an estimate: telling an
agent from a person is a judgement the SDK makes, not a fact.

- **Agents**: runs the SDK judged to be an agent's, and every run that came in by a link, WebMCP or
  your site's own code.
- **People**: runs on the page the SDK judged to be a person's.
- **On the page, not told apart**: runs on the page with no judgement. They could be people or
  agents that use the page as people do, so they are counted on their own rather than guessed at.
- **Count likely agents as agents**: switch it off to leave runs the SDK only thought were an
  agent's out of the comparison.
- **Version** narrows the comparison to one version. The table by version always shows every
  version, so you can see a change on each side.

The goal-met rate is shown as a 95% range from 20 runs; with fewer, you see the counts. The median
time to goal is worked out from time bands, so it is close, not exact. **How this is worked out**,
under the comparison, says the same on the page.

## When links arrive half-filled

An agent builds a link from what your brief tells it. A journey's **Results** tab shows, under
**How links fill this journey**, how well those links work:

- **Filled everything**: the share of links that left no argument missing or invalid, for the
  newest version and the one before it.
- For each argument, how often links left it **missing** or sent a value the page found **not
  valid**, by version, with its type and whether it is required.
- **What agents are told**: the argument's description in the journey, which is the line a brief
  shows for it. When one argument keeps arriving missing or wrong, that line is the one to fix.
  Edit the journey's fields or the brief, publish, and compare the next version.
- Names links carried that the journey doesn't have. The page leaves them alone.
- What the links said sent them, such as ChatGPT. This is the agent's own word, and nobody checks
  it.

StepHook never collects what a link carried for an argument: only the argument's name. A link
never submits, and passwords, payment details and one-time codes never go in one.

## What your site fills in

When a journey takes a field's value from a [variable](/sdk/variables/), its **Results** tab shows
under **What your site fills in** how that went, for the runs of the newest version:

- **Filled in**: your site had a value and it was used.
- **Missing**: your site had none, so the customer typed it, or the agent was asked where a link may
  change the field. If this is common, ask a developer whether the page sets the variable in time,
  and for every customer.
- **Didn't fit or was refused**: the value broke the step's limits, or your form didn't accept it.

The other runs had something in the field already, or used the link's own value. StepHook counts what
happened and never receives the value.

## Links to journeys you don't offer

**Links to journeys you don't offer** lists the journey IDs that links named over the period when
the journey didn't run, with how many links and when the last one came:

- **No journey with this ID**: the site has no such journey. It is something an agent expected to
  be able to do here, and a candidate for a new journey.
- **Switched off**: the journey exists but is switched off, so every one of these links went
  nowhere. Open its settings to see why it is off.

A name that can't be a journey ID is counted on its own line and never kept, so nothing a link
carried by mistake ends up in your results. Only links are counted: when an agent looks for an
action through WebMCP and doesn't find one, the page isn't told, so StepHook can't see it.

## Where agents struggle

The Results page also ranks journeys by how much worse each is doing than it did, with where the
trouble happens and what to try. See [When agents struggle](/product-teams/when-agents-struggle/).

## Reading a failed run

Below the journeys, **Runs that went wrong** lists the newest 200 runs from the last 30 days that
failed, were abandoned, or completed without meeting the goal. Filter them by journey, version,
what went wrong and the step they stopped at. Like the rest of Results, the list is about an hour
behind your site, and an abandoned run appears the morning after, once it has been quiet long
enough.

Open a run to see its trace:

- **What happened** lists the run's events in order, each with the time since the one before. A
  step shows its kind and the marker key it looks for. The step where the run broke is marked
  "Broke here", with its error code and a link to what the code means.
- **Off the path** marks a step that was done while the run was somewhere else, such as a person
  pressing a button the journey had not reached yet.
- The goal's **report** fields are shown where the run ended. They are the only values a trace
  holds.
- **Arguments** lists each argument of the journey with its type and whether this run had it:
  supplied, missing, not valid, or not known. StepHook never collects what anyone typed, so a
  trace can't show it. The steps and arguments are the journey's as it is in the editor today,
  which may be newer than the run's version.

**Copy for your developer** copies the trace as plain text: the journey ID, version, run ID, the
step it stopped at, its error code and each event. Paste it into an issue or a message.

A trace does not show the page address: the events your site sends don't carry it.

## Step error codes

A run that broke at a step names one of these codes. They never change.

### not_found

The step's marker is not on the page. The element was removed, renamed, or is rendered later than
the step waited for. Ask your developer to check that the element still carries its
`data-stephook-key`.

### not_operable

The element is on the page but could not be used: it is disabled, hidden or covered by something
else, such as a cookie banner.

### rejected

The site refused the input, for example a field's own check said the value is not valid. The run
stays at the step so the value can be corrected; it ends only if nothing else happens.

### timeout

The step waited too long for its element or the next page.

### unexpected

The page did something the journey doesn't describe, such as going to another page in the middle
of a step. Check that the journey's steps match how the page works today.
