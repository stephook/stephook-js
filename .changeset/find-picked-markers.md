---
'@stephook/cli': patch
---

`stephook check` and `stephook try` find a marker where code picks between two, such as `dataset.stephook = isTyre ? 'tyre-size' : 'mileage'`. `stephook try` now also follows `draft-marker-missing: 'off'`, as its message says.
