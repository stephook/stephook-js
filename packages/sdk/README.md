# @stephook/sdk

The StepHook runtime: it runs journeys on the page, for agents and for people. Pre-release:
nothing here is public API yet. The SDK shell (`init`, targets, settings) comes next.

## The statechart interpreter

`src/engine` runs the machine that `compileJourney` from `@stephook/protocol` makes from a
journey. It is internal: the SDK calls it through the `JourneyEngine` seam (`createMachine`, then
`send`, `subscribe`, `snapshot`, `restore` and `stop` on the run), so another interpreter could
stand in.

It runs one fixed shape: one state per step, guarded transitions for a `branch`, one timer per
state and the final outcomes. There are no parallel or history states and no dependencies.

- **Events.** Both targets send the same step events: `done` (a `read` on `webmcp` carries the
  element's text as `value`), `error` with a step error code, `approve` and `decline` at a
  `confirm`, `seen` with the visible markers at a `branch`, then `goal.met`, `goal.failed` and
  `abandon` at any step. An event naming a step the run is not at is ignored.
- **Outcomes.** A run ends in one of `succeeded`, `failed`, `person_declined`, `handed_over`,
  `abandoned` or `wrong_outcome`. The context records the step it ended at and the error code
  (`timeout` when a step waited too long, `read_invalid` when a read value doesn't fit its schema).
- **Never breaks the page.** An error inside the interpreter is caught, reported once through the
  `report` option, and ends the run as `failed` with the code `engine_error`. A subscriber's error
  is reported, and the other subscribers and the run carry on.
- **Snapshots.** `snapshot()` is plain JSON; `restore()` continues a run of the same machine
  (same journey hash), its timer with the time it had left.

The compiled machine is XState's JSON format. A test runs every scenario through XState too and
checks it ends the same way. To see a machine, paste a file from
`packages/protocol/test/machines/` into Stately's visualiser.
