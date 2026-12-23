---
'stephook': minor
---

Add `stephook publish`, `stephook rollback <version>` and `stephook kill`. They publish the draft written in the dashboard, make an earlier version live again, and switch a journey or the whole site off and back on. All three take a site token with the scope `publish` in `STEPHOOK_TOKEN`.
