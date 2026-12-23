---
title: Learn from results
description: The loop from a published change to what it did, with a worked example of lowering declined runs.
sidebar:
  order: 7
---

A journey you publish is a first try. StepHook shows you how real runs of it go, so that you can
change it and see whether the change helped.

## The loop

1. **Publish** your draft. Each version of your site's journeys is kept, and every run is tied to
   the version that produced it.
2. **Wait for runs.** Numbers are added up every hour, so they are about an hour behind your site.
3. **Read [your results](/product-teams/results/)** for each journey: how many runs, how they
   ended, and whether they met the goal.
4. **Find the trouble.** [Where agents struggle](/product-teams/when-agents-struggle/) ranks your
   journeys by how much worse each is doing than it did, and names the step.
5. **Change one thing.** Edit the journey and publish, or
   [run an experiment](/product-teams/run-an-experiment/) to try another action description beside
   the one you have.
6. **Compare** the new version with the one before, and keep or undo the change.

You don't have to keep watching. When a journey leaves its usual range,
[StepHook emails](/product-teams/when-agents-struggle/#alerts) your admins and editors.

## A worked example

A car insurer offers a journey that gets a quote. An agent fills in a ZIP code, the run stops while
the user approves sharing it, and the price comes back. The numbers below are made up to show the
steps.

### 1. See the trouble

On **Results**, under **Where agents struggle**, the quote journey's worst sign is
[Declined](/product-teams/when-agents-struggle/#declined): 30% of runs (36 of 120), up from 14% the
week before. Opening it shows that the runs stop at the confirmation that shares the ZIP code.

### 2. Guess why

People say no to what surprises them. The action description reads "Get a car insurance quote". It
doesn't say that the ZIP code is sent to the insurer, or that the user will be asked first. So the
agent doesn't tell the user either.

### 3. Change it and publish

Edit the journey's [action description](/product-teams/build-a-journey/#describe-the-action-for-agents):

> Get a car insurance quote. The ZIP code where the car is kept is sent to us to work out the
> price, and the user is asked to approve that first.

Save, and publish.

This description is what an agent reads when it uses the action through WebMCP. Runs that come by a
link don't read it, so they aren't a measure of this change. Narrow **Way in** to **WebMCP** before
you compare.

### 4. Compare

Give the new version a week of runs, so that both sides cover the same days of the week. Then open
the Declined sign again. A dashed line on its chart marks where most runs moved to the new version.
Here the new version has 12% declined (13 of 108).

Check the journey's **Results** tab too. It compares completion and goal met for the newest version
with the one before. A change that lowers one number can raise another.

This comparison is before against after, so something else may have changed in between, such as a
marketing campaign. To compare two descriptions over the same days, run an
[experiment](/product-teams/run-an-experiment/) instead.

### 5. Keep it or undo it

If the new version is better, there is nothing more to do. If it is worse, roll back to the version
before. Runs after a rollback [count towards that version](/product-teams/results/#rollbacks).
