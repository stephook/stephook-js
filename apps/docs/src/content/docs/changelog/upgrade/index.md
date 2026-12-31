---
title: Upgrade guides
description: How to move to a version that has a breaking change.
sidebar:
  order: 1
---

Until 1.0, a breaking change raises the minor version (see
[RELEASING.md](https://github.com/stephook/stephook-js/blob/main/RELEASING.md)). Each one is listed
in the package's changelog and links a guide here that says what changed and what to do.

- [SDK 0.14.0](/changelog/upgrade/0-14-0/): variables and analytics ids are functions, `callTool`, and the status tool.

## For maintainers

A changeset for a breaking change links its guide, so the link shows in the changelog:

```md
Renamed `foo` to `bar`. [Upgrade guide](/changelog/upgrade/0-2-0/)
```

Write the guide as `src/content/docs/changelog/upgrade/<version>.md`, with the version's dots
replaced by dashes.
