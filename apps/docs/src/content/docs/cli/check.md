---
title: Check journeys against your code
description: Fail CI when a live journey uses a marker your code no longer has.
sidebar:
  order: 4
---

```sh
npx stephook check
```

Checks your journeys against the markers in your code: your [drafts](/cli/drafts/) when no site is
linked, else what `stephook pull` copied. To check another file, pass it with `--file`. The check
reads only: it needs no account, makes no network request and writes no file.

It fails, with a non-zero exit code, when a journey that is live uses a `data-stephook` that is
not in your code, or a [variable](/sdk/variables/) your code never gives. A journey is live when it is published, not killed and not switched off. A draft on
your machine is not live, so what it lacks is a warning. Use the check in CI after a pull:

```yaml
- run: npx stephook pull
  env:
    STEPHOOK_TOKEN: ${{ secrets.STEPHOOK_TOKEN }}
- run: npx stephook check
```

## What it checks

| Check                    | Level | Finds                                                                                               |
| ------------------------ | ----- | --------------------------------------------------------------------------------------------------- |
| `bundle-invalid`         | error | A journey or setting in the file that isn't valid.                                                  |
| `bundle-advice`          | warn  | Something valid but worth fixing, such as a setting for a journey that doesn't exist.               |
| `marker-missing`         | error | A key that a live journey uses and your code doesn't have. It names the journey and the step.       |
| `draft-marker-missing`   | warn  | The same, for a key that only drafts and switched-off journeys use.                                 |
| `marker-unused`          | warn  | A key in your code that no journey uses yet.                                                        |
| `variable-missing`       | error | A variable that a live journey fills in and your code doesn't give. The user has to type it.        |
| `draft-variable-missing` | warn  | The same, for a journey that is a draft or switched off.                                            |
| `variable-name`          | warn  | A variable your code gives with a name no journey can use, such as `Phone-Number`.                  |
| `value-on-field`         | warn  | `data-stephook-id` on a form field. A value names a row the user picks, never what the user types.  |
| `value-personal`         | warn  | A `data-stephook-id` that looks like an email address or a long number. A value is a public id.     |
| `secret-field`           | error | A journey that takes a password, payment detail or one-time code. The user types those on the page. |

The search for markers is the one [`register`](/cli/register/#how-the-search-works) uses: plain
text, the same in any framework, over the files git tracks. A key must be written out in full.

## Change a check's level

Set a check to `off`, `warn` or `error` under `checks` in `stephook.config.ts`, for example
`checks: { 'marker-unused': 'off' }`.

## Output

`--format` sets what it prints:

- `text`, the default: one line per finding, with the file and line where there is one.
- `json`: `{ findings, summary }`, for scripts.
- `sarif`: SARIF 2.1.0, which GitHub code scanning reads.
- `prompt`: a request to paste into your coding agent, filled in from a fixed template. It asks the
  agent to change only what the findings name.
