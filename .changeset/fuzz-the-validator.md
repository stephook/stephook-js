---
'@stephook/protocol': patch
---

`validateJourney` and `validateBundle` answer with an error, and no longer throw, when a journey's `intent` or an entry of `expose` is an object that has no text form.
