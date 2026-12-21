---
title: Send runs to PostHog or Amplitude
description: Send each finished run of a journey to your own PostHog or Amplitude project, joined to the visit it belongs to.
sidebar:
  order: 11
---

StepHook can send each finished run of a journey to your PostHog or Amplitude project. You see
agents and people side by side in the product you already use, on the same sessions as your own
events. StepHook sends the runs. It does not read anything back from it.

Only an admin can set this up. Open a site, choose **Site settings**, and find **Send runs to your
analytics**. A site can send to one PostHog project and one Amplitude project.

## Set it up

1. Choose **where your project is**. For PostHog, that is US Cloud, EU Cloud, or the address of
   your own PostHog or of a proxy in front of it. For Amplitude, it is US or EU.
2. Paste your **key**: the project API key in PostHog, or the API key of the project in Amplitude.
3. Choose **Save**.

StepHook sends one test event, named `stephook_test`, with the key before it saves anything. If
PostHog or Amplitude refuses it, the page says why beside the key and nothing is saved. Once saved, the key
is kept encrypted and never shown again; the page shows its last four characters so you can tell
which key it is. To change it, type a new one and save. A new PostHog address needs the key typed
again, so a saved key is only ever sent where you sent it.

**Send a test event** sends another `stephook_test` at any time with the saved key.

## What is sent

One event, `stephook_journey_run`, for each run that ends in your **production** environment, a
few minutes after it ends. Runs on the test channel and StepHook's own checks are never sent, and
nothing a person typed ever is.

Runs are reported by your visitors' browsers, the same way your analytics product's own events are.
Your site key is public, so anyone can send StepHook a run that never happened. Every event carries
`client_reported: true` to say so: read the numbers as estimates, not as records of payments or
orders.

| Property          | What it is                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `journey_id`      | The journey, by its ID.                                                                                   |
| `intent`          | What the journey does, such as `request.quote`.                                                           |
| `config_hash`     | The published version the run used.                                                                       |
| `run_id`          | The run, the same on every event of it.                                                                   |
| `environment`     | The environment, such as `production`.                                                                    |
| `channel`         | How the run came: `page`, `webmcp`, `url` or `bot`.                                                       |
| `agent_class`     | The kind of agent, where StepHook could tell. Empty until classification exists.                          |
| `variant`         | The experiment variant, if the run was in one.                                                            |
| `path`            | How the run ended: `completed`, `declined`, `abandoned` or `failed`.                                      |
| `goal`            | Whether the journey's goal was met: `met`, `not_met` or `unknown`.                                        |
| `reason`          | Why the run ended early, where there is one, such as `stale`.                                             |
| `step_id`         | The step the run ended at, where there is one.                                                            |
| `error_kind`      | What went wrong at that step, if it failed.                                                               |
| `duration_ms`     | From the run starting to it ending.                                                                       |
| `client_reported` | Always `true`: runs are reported by the visitor’s browser, without a sign-in, so treat them as estimates. |
| `report_<name>`   | Each named report field the run read, as `report_<name>`, only when that is switched on.                  |

Switch on **Also send each step** to get one `stephook_journey_step` event for every step of a run
as well:

| Property          | What it is                                               |
| ----------------- | -------------------------------------------------------- |
| `journey_id`      | The journey, by its ID.                                  |
| `intent`          | What the journey does.                                   |
| `config_hash`     | The published version the run used.                      |
| `run_id`          | The run the step belongs to.                             |
| `environment`     | The environment.                                         |
| `channel`         | How the run came.                                        |
| `variant`         | The experiment variant, if any.                          |
| `step_id`         | The step.                                                |
| `client_reported` | Always `true`, as on the run event.                      |
| `step_event`      | What happened: `done`, `error` or `confirm`.             |
| `cause`           | For `done`: `done`, `skipped`, `approved` or `declined`. |
| `off_path`        | For `done`: true when the run was at another step.       |
| `error_kind`      | For `error`: such as `not_found` or `rejected`.          |
| `confirm_level`   | For `confirm`: `ask`, `passkey` or `out-of-band`.        |
| `confirm_answer`  | For `confirm`: `confirmed`, `declined` or `stale`.       |

Switch on **Also send report fields** to add the named values a journey reads from your page, such
as a price it showed, as `report_<name>` properties of the run.

## The same visit in your analytics

When your page gives the StepHook SDK your analytics product's own anonymous ID and session ID, each
run is sent under them, so it lands on the same person and session as your own events. Without
them, a run is sent under its own ID: PostHog keeps it without a person profile, and Amplitude
under a device ID made from the run. Either way, StepHook sends an ID with every event, so your
analytics keeps only one copy if an event is ever sent twice.

## When a send is refused

The page shows when runs were last sent, how many were sent in the last day, and the last problem
in plain words. StepHook tries a refused batch again, waiting longer each time, for about a day.

If PostHog or Amplitude keeps refusing runs for six hours, for example because the key was revoked, StepHook
turns sending off and emails the organization's admins. Check the address and key, save them, and
switch **Send runs** back on.

To stop for good, choose **Remove**. StepHook stops sending and forgets the key.
