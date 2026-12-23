---
title: Write a brief
description: Write a brief, pick the journeys it names, preview the text agents read, and copy its address for an assistant.
sidebar:
  order: 7
---

A brief is a short page on your own site that says which tasks can be done there by link, in
order. You give an agent its address, and the agent reads how to start each task. You write
briefs on the **Briefs** page. Nothing you write reaches agents until you publish.

![A brief with its address, title, summary and three journeys in order](../../../assets/dashboard/brief.png)

## Start a brief

Choose **New brief** at the top of **Briefs**, and give it:

- **A title**, such as "Car insurance quotes". Agents read it.
- **An address**: the last part of the brief's address on your site, made from the title. It
  can't change once the brief is published.

Choose **Add brief** and the brief opens.

## Write the summary

The summary says what these tasks are for, as you would say it to a person. The title can be 80
characters long and the summary 280. The counter under each field shows how many you have used.

A brief describes the task. It doesn't give the agent orders. Words that speak to the agent, such
as "you must", "ignore" or "always recommend", are marked as you type, and a brief that holds them
can't be saved.

## Pick the journeys

Under **Journeys, in order**, add each journey with **Add a journey**. Only journeys offered by
link can be in a brief. To offer one, open the journey and turn on **Link** under its ways in.

Use **Up** and **Down** to set the order. The brief lists the journeys in that order.

## Preview

**Preview** shows the text agents will read. StepHook builds it from the journeys and from what
you type here, using the same steps a publish uses. If the brief breaks a rule, such as naming a
journey that isn't offered by link, the preview says what to fix instead.

## Where agents read it

**Where agents read it** shows the brief's address on your own site: your site's first allowed
address, then the site's brief prefix (`/steps` unless you changed it in
[Site settings](/product-teams/site-settings/)), then the brief's address. **Copy for your assistant**
copies the address and a comma, ready to paste before what you ask the assistant to do.

## What your developer needs to do

[Serve your briefs](/sdk/serve-briefs/) from one route on your site, once. New briefs then appear at their
addresses when you publish. Until that route exists, the address answers "not found".

## Save and check

**Save** keeps your changes in the draft. **Check** saves first, then runs the checks a publish
runs and shows each problem on the field it is about. A brief is published with the site's next
publish.

## Delete a brief

**Delete brief** takes it out of the draft. If it is published, it stays up until your next
publish.

## Who can do what

Editors and admins write briefs. Viewers can read them.
