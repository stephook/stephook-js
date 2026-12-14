---
'@stephook/protocol': minor
---

`compileJourney(journey)` compiles a journey to a statechart in XState's JSON format, with one
state per step and the run outcomes as final states. Also `coerceRead`, `hashJourney`,
`outcomes` and `defaultTimeouts`. A step id can no longer be `goal` or an outcome's name, and a
`read` schema's type must be one a page's text can become.
