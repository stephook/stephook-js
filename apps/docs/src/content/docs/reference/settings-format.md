---
title: Settings format
description: What a product team changes about its journeys without changing their steps, as the site bundle holds it.
sidebar:
  order: 4
---

Settings are what your product team changes about journeys without changing their steps. They are data,
and they travel in the signed [site bundle](/sdk/settings/) with the journeys they change. Your team
sets them in the dashboard. This page is for reading a pulled file or debugging a run: you never write
settings by hand.

```json
{
  "links": "fragment",
  "journeys": {
    "get-quote": {
      "enabled": true,
      "expose": ["url"],
      "tool": { "description": "Get a monthly car insurance quote from a ZIP code." },
      "confirm": { "share-details": { "required": true } }
    }
  }
}
```

| Field      | Holds                      | What it does                                                                                       |
| ---------- | -------------------------- | -------------------------------------------------------------------------------------------------- |
| `links`    | `fragment` or `hash-route` | How links to the site's journeys are written. `fragment` is the default. See [links](/sdk/links/). |
| `journeys` | An object, by journey id   | The settings of each journey. One that isn't listed runs as it is written.                         |

## A journey's settings

Every field is optional. One that is left out leaves the journey as it is written.

| Field        | Holds                                            | What it does                                                                                       |
| ------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `enabled`    | `true` or `false`                                | `false` switches the journey off: it is neither offered nor followed.                              |
| `expose`     | A list of `url` and `webmcp`, which may be empty | Replaces the ways in that the journey names.                                                       |
| `tool`       | `name`, `description` or both                    | Replaces the words agents read. The only text that settings can change.                            |
| `confirm`    | By step id, `{ "required": true }` or `false`    | Whether a run must pass that [confirmation](/sdk/confirmation/#what-your-product-team-can-change). |
| `variants`   | By variant id, `{ "description": "…" }`          | Other descriptions of the tool, for a rule or an experiment to use.                                |
| `targeting`  | A list of rules                                  | [Targeting by agent](#targeting-by-agent), below.                                                  |
| `experiment` | `variants` and `agents`                          | [Experiments](#experiments), below.                                                                |

What is stopped by a kill switch is not a setting. It is in the bundle's `killed`, beside the settings,
and comes before all of them. See [kill switches](/security/kill-switches/).

## Targeting by agent

A journey's settings can decide which visitors agents' ways in offer the journey to, and which
description of its tool they read. The rules are data in the signed site bundle, and the SDK
applies them on the page, so changing them needs no release of the site.

The format and the SDK support these rules today. The dashboard has no page to set them yet.

```json
{
  "journeys": {
    "get-quote": {
      "variants": {
        "short": { "description": "Get a car insurance quote from a ZIP code and a car." }
      },
      "targeting": [
        {
          "id": "named-agent",
          "agent": "declared",
          "name": "Example-Agent",
          "enabled": true,
          "variant": "short"
        },
        { "id": "no-unknown-agents", "agent": "likely_agent", "enabled": false }
      ]
    }
  }
}
```

### Rules

`targeting` is a list of up to 32 rules. Each rule has:

| Field     | Holds                                         | What it does                                                       |
| --------- | --------------------------------------------- | ------------------------------------------------------------------ |
| `id`      | A name, unique in the journey's rules         | Names the rule. Events of a visit it matched carry it as `rule`.   |
| `agent`   | `signed`, `declared`, `likely_agent`, `human` | The class of visitor it matches.                                   |
| `name`    | Text, at most 64 characters                   | For `signed` and `declared` only: matches only the agent so named. |
| `enabled` | `true` or `false`                             | Whether the journey is offered to the visitors it matches.         |
| `variant` | A variant id                                  | Which of the journey's `variants` gives the description they read. |

The classes are described in [Browsers and agents](/reference/browsers-and-agents/). Telling an
agent from a person is an estimate: many agents look like a person on the page, so a rule for
`likely_agent` misses them, and a rule for `human` reaches them.

### Variants

`variants` holds other descriptions of the journey's tool, by variant id. A variant changes the
description only. The tool's name stays the same for every visitor, so agents and results can
always find the tool by it.

### The order

For each visit, the SDK decides in this order:

1. **Kill switches.** A journey stopped by a kill switch in the bundle, or by StepHook's global
   flag, is stopped, whatever a rule says.
2. **The first rule that matches the visitor.** It says whether the journey is offered, and which
   variant's description is read. A rule can switch on a journey that settings switch off, for the
   visitors it matches.
3. **The journey's own settings,** when no rule matches: `enabled`, then the journey as written.

For the description, an experiment's variant for the visit comes before the rule's variant.

### What a rule changes

A journey that a rule switches off has no tool for that visitor, and a link to it fills nothing:
the SDK reports the link as `turned_off`. The observer still follows runs on the page, so results
keep counting what visitors do by hand.

A rule changes nothing else. It can't remove a confirmation or change its level, change a step, or
change a brief.

When the visitor's class changes during a visit, for example once input arrives in a machine-like
way, the SDK applies the rules again: it takes away a tool a rule now switches off, and offers one
a rule now switches on.

## Experiments

An experiment tries descriptions of a journey's tool against each other. Each visit reads one of
them, and its events say which.

```json
{
  "journeys": {
    "get-quote": {
      "variants": {
        "quote-a": { "description": "Get a car insurance quote." },
        "quote-b": { "description": "Get a car insurance quote from a ZIP code and a car." }
      },
      "experiment": { "variants": ["quote-a", "quote-b"], "agents": ["Example-Agent"] }
    }
  }
}
```

| Field      | Holds                                | What it does                                                                      |
| ---------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| `variants` | Two to four ids from `variants`      | The descriptions to try. The first is the one the others are compared with.       |
| `agents`   | Up to 32 names, or leave the key out | Only agents that give one of these names take part. Without it, every visit does. |

- **Assignment.** The SDK picks a variant at random, evenly, the first time a visit needs one. It
  keeps the variant's id in the tab's `sessionStorage`, so an agent reads the same words on the
  next page. Nothing identifies the visitor. Where storage is blocked, each page picks again.
- **Reach.** Only agents that use the WebMCP action read a variant. Links and briefs always use the
  published description. The tool's name never varies.
- **Who is offered the journey** doesn't change: targeting rules and kill switches still decide.
- **Older SDKs** ignore an experiment and use the published description. The SDK needs version 0.5.0
  or later.
- An experiment the SDK can't read, such as one that names a variant that isn't there, is ignored.
