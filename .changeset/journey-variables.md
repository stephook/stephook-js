---
'@stephook/protocol': minor
'@stephook/sdk': minor
'stephook': minor
---

Variables: a journey can fill in what the page already knows, such as the signed-in customer's phone number.

- Your code sets one with `stephook.setVariable('phone', user.phone)`, and forgets them all with `stephook.clearVariables()`. The value goes into the field. It is never stored, never in an event and never in an answer to an agent.
- A `fill` or `choose` step takes it with `variable: 'phone'`. The step is then not an argument, and a link's value for it is left out. With `override: true` a link or an agent may give another value.
- A new event, `variable`, says whether a step used its variable, and never the value.
- `stephook register` reports the names of the variables your code sets. `stephook check` fails when a live journey uses one your code doesn't set.
- An SDK or a CLI from before this release doesn't know the field: update them before a journey uses a variable.
- A run kept for the next page no longer holds the site's own message about a value it refused.
