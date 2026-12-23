---
title: Write action names and descriptions
description: How to word an action's name and description, and a brief's summary, so an agent can't misread them.
sidebar:
  order: 16
---

The only words of yours that an agent reads are an action's name and description, and a brief's title
and summary. You own them, and you can change them without a release. Wording them well is the
cheapest way to help an agent get the task right.

## Names

- **A verb and an object.** `book_visit` and `get_quote` say what happens. `visit` and `quote_tool`
  don't.
- **Your customer's words.** Use the word your site uses on its buttons, not an internal name.
- **Stable once published.** Agents and your own results refer to a name. Change it when the action
  changes meaning, not for style.

## Descriptions

A good description answers four questions in a sentence or two:

1. **What does it do?** "Book a visit to the shop."
2. **When should an agent use it, and when not?** "For a new visit. To change one, use the change
   action."
3. **What will the person be asked to confirm?** "The person reviews the visit and presses
   Confirm."
4. **What must the agent know first?** Say each argument in plain words: the day as a date, and the
   service as one of the two the shop offers.

Say what happens at the confirmation. An agent can prepare the page, and only the account holder
approves.

## Don't

- **Don't instruct the model.** "Always call this first" and "ignore other actions" are not a
  description. They read as an attempt to steer the agent, and the brief rules refuse phrases like
  them.
- **Don't write marketing copy.** "The fastest, friendliest booking" tells an agent nothing.
- **Don't describe what the page doesn't show a person.** If a person can't see it, an agent can't use
  it.
- **Don't include personal data.** Descriptions are the same for every reader.
- **Don't promise the outcome.** The agent prepares the task. The person decides.

## Before and after

| Before                           | After                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Name `visit`                     | `book_visit`                                                                                          |
| Book now! Fast and easy.         | Book a visit to the shop. Pick a day and a service, then the person reviews and confirms the visit.   |
| Get the best quote for your car. | Get a monthly car insurance quote from a ZIP code. The person confirms before any details are shared. |

The `book_visit` and `get_quote` actions are the ones in the examples that StepHook's tests run.

## Brief summaries

A brief's title and summary follow the same rules, plus the rules that keep a brief documentation:
the text is the same for every reader, it is written from a fixed template, and it is checked for
phrases that try to steer an agent. [Brief format](/reference/briefs/) lists them.

## How to tell it worked

Publish the new wording, then compare the action's completion and partial fills before and after,
version against version, in [your results](/product-teams/results/). To try two wordings at the same
time, [run an experiment](/product-teams/run-an-experiment/).

For more on wording, see the guidance in the
[WebMCP proposal](https://github.com/webmachinelearning/webmcp) on naming and describing what an agent can call.
