---
'@stephook/sdk': minor
---

**Breaking: the SDK is now `init`, `tools`, `callTool` and `on`.** [Upgrade guide](/changelog/upgrade/0-13-0/).

- **StepHook keeps no value of a variable.** Give `init` a function for each: `variables: { phone: async () => (await getCurrentUser())?.phone }`. StepHook asks it each time it fills in a field, so after a sign-out there is nothing to clear, and the next person's form can't get the last one's details. `setVariable` and `clearVariables` are gone.
- **If the customer changes while a journey is going on, the run stops.** StepHook takes back what it filled in, and never puts the details of two people in one form.
- **`identify` is a function in `init`,** asked for each event: `identify: () => ({ sessionId, personId })`. An id may be a number, and one with an `@` in it is left out.
- **`stephook.callTool(name, args, { signal })` calls a tool.** `stephook.tools()` returns plain data, with no `call` on each tool. Calls take turns, and a name the page doesn't have is answered, not thrown.
- **`register` is gone.** A site's journeys come from StepHook.
