# @stephook/sdk

The StepHook runtime: it follows journeys on the page, whoever acts. Pre-release: nothing here is
public API yet. The SDK shell (`init`, the observer, the drivers, settings) comes next.

## The statechart interpreter

`src/engine` runs the machine that `compileJourney` from `@stephook/protocol` makes from a
journey. It is internal: the SDK calls it through the `JourneyEngine` seam (`createMachine`, then
`send`, `subscribe`, `snapshot`, `restore` and `stop` on the run), so another interpreter could
stand in.

It reads only `stephook.machine/v0` and runs one fixed shape: one state per step, one timer per
state and the final outcomes. There are no parallel or history states and no dependencies.

- **One writer.** The observer holds the run and is the only one that sends events. A driver gets
  `run.view`, which has `snapshot` and `subscribe` and no way to change the run: it paces itself by
  the current state and acts on the page, where the observer sees it.
- **Events.** `done` (at a `read`, with the element's text as `value` when an agent will get it),
  `error` with a step error kind, `approve` and `decline` at a `confirm`, `seen` with the visible
  markers at a `branch`, then `goal.met`, `goal.failed` and `abandon` at any step. An event naming a
  step the run is not at is ignored. A step event carries `actor: 'webmcp'` when that driver
  performed the action, and no actor otherwise.
- **Steps that may be skipped.** A state marked `optional`, or `required: false`, still waits for
  its event. The observer sends `done` (or `approve`) once it sees the step was passed over.
- **Errors.** `rejected` keeps the run at its step with the site's message in `context.rejected`,
  so the input can be corrected. The message is for the driver to return to the agent: it goes as
  soon as the run moves, and must not be sent in an event. Every other kind ends the run as
  `failed`, with the kind and the marker in `context.error` and the step in `context.step`.
- **Outcomes.** A run ends in one of `succeeded`, `failed`, `person_declined`, `handed_over`,
  `abandoned` or `wrong_outcome`. After a `takeOver` the run still waits for the goal, and
  `context.handedOver` names the step, so a run the person finished is `succeeded` with it set.
- **Never breaks the page.** An error inside the interpreter is caught, reported once through the
  `report` option, and ends the run as `failed` with the kind `unexpected` and `internal: true`. A
  subscriber's error is reported, and the other subscribers and the run carry on.
- **Snapshots.** `snapshot()` is plain JSON; `restore()` continues a run of the same machine (same
  format and journey hash), its timer with the time it had left.

## Settings

`src/settings` fetches the settings file and decides whether to apply it. It is internal until the
SDK shell wires it in: `createSettingsClient(options)`, then `get`, `subscribe`, `source`,
`version` and `refresh` on the client, and `isStopped(settings, journeyId)`.

- **Never waits.** The client starts with the copy saved on an earlier page, or with the defaults in
  code. `refresh()` fetches the file in the background, with 3 seconds to arrive. `source` says
  which is in use: `stephook` (a fetched file), `saved` or `defaults`.
- **Two signatures.** A file is signed over its exact bytes with ES256 and ML-DSA-65. Every browser
  checks ES256. One whose own WebCrypto has ML-DSA-65 checks that too, and then both must verify.
  No cryptography library is loaded. The check is a separate chunk, loaded when a file arrives.
- **Rejected files change nothing.** A bad or missing signature, an unknown key, another site or
  environment, a wrong shape or a version lower than one already applied is reported once through
  `onRejected`, and the settings in use stay.
- **No site key, no request.** Without a `siteKey` or a `settingsUrl` nothing is fetched or read.
- **Self-hosted.** A file at `settingsUrl` is plain JSON, unless `publicKeys` is given: then it must
  be signed with them. `@stephook/sdk/sign` makes the keys (`createSettingsKeys`) and signs a file
  (`signSettings`), on Node 24.7 or later.

StepHook's own public keys are not in the SDK yet, so a file from StepHook is rejected as
`unknown_key` for now.

### Post-quantum ready

ES256 is not safe against a large quantum computer, and ML-DSA-65 is designed to be. **The
ML-DSA-65 signature protects only visitors whose browser checks it natively.** In the others, ES256
is the only check, so a quantum computer that can forge ES256 could forge a file for them.

`settingsVerifiers` in `src/settings/verify.ts` maps each `alg` to the code that checks it:

- A browser that gains ML-DSA-65 starts to require it by itself, with no new release.
- Once every browser has it, a release removes its `isSupported`, and ML-DSA-65 is required
  everywhere. Files already carry both signatures, so nothing else changes.
- Another algorithm is another entry. A signature that an SDK has no key for is ignored, so files
  can carry it before the release that requires it.

The SDK's keys and the browser decide what is required, never the file, so a file can't ask for
less. A site that gives only ES256 keys in `publicKeys` needs only that signature.
