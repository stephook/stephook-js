---
'@stephook/sdk': patch
---

A confirmation answered as soon as it opens is now counted. When a click opened a dialog and the
dialog was answered and closed within about 50 ms, the run stayed at the click until it timed out.
