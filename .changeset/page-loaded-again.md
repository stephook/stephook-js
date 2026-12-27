---
'@stephook/sdk': patch
'@stephook/cli': patch
---

`runJourney` and `stephook try` say when the page loaded again while a journey ran, for example because a dev server reloaded it. Before, they failed with "Cannot read properties of undefined".
