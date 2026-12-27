---
'@stephook/cli': minor
'@stephook/protocol': patch
---

`stephook register` and `stephook check` find the variables your code gives `stephook.init`, as in `variables: { phone: … }`. They no longer look for `stephook.setVariable`, which SDK 0.13.0 removes. What coding agents are told says the same, and warns against returning a value kept in browser storage.
