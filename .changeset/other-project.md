---
'@stephook/sdk': patch
'@stephook/cli': patch
---

A page with a site key no longer runs the journeys of another project whose `stephook dev` is running. It loads its own site's published journeys, and the dev overlay and the console name the project. `stephook dev` says which project it serves.
