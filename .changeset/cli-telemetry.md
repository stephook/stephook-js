---
'stephook': minor
---

Add `stephook telemetry` (`status`, `enable`, `disable`) and the opt-out anonymous usage telemetry
behind it: a one-time notice, `STEPHOOK_TELEMETRY_DISABLED` and `DO_NOT_TRACK`, off in CI. This
release sends nothing yet: no telemetry destination is set.
