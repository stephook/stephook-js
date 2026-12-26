---
'@stephook/cli': patch
---

Fixes from watching coding agents set StepHook up alone.

- `stephook try` says when the element that marks the end of a journey already shows before it starts, instead of waiting 30 seconds and naming no cause.
- `stephook try` uses the examples of steps inside a branch, and asks for a value by name when there is none.
- `stephook guide` says what to do when one line on the page shows both errors and success, and when an older `stephook` is installed on the machine.
- `stephook try` says when the project's SDK is too old to read `data-stephook`.
- `stephook init` prints the script tag for SDK 0.9.0.
