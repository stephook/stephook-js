---
'@stephook/sdk': patch
---

Events are sent as a run ends and at most five seconds after they happen, not only when a batch fills
or the page is left. On a site with a service worker that answers only some requests, such as most
caching workers, Chromium drops a request made as the visitor leaves, and the visit's events were lost.
