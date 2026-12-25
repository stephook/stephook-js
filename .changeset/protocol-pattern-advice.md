---
'@stephook/protocol': patch
---

`validateJourney` warns of a `pattern` that is not a regular expression with the `u` flag, such as `^\d{3}\-\d{4}$`, and says how to write a `start` page or a `variable` name that is wrong. `fitsPattern` checks a text against a pattern as the SDK does.
