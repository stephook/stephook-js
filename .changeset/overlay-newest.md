---
'@stephook/sdk': patch
'@stephook/cli': patch
---

The dev overlay says whether the draft or the release you pulled is still the newest in StepHook. `stephook dev` asks StepHook with your sign-in, at most once a minute and only while the overlay is open. It never pulls by itself, and signed out or offline it says nothing.
