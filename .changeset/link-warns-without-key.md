---
'@stephook/cli': patch
---

`stephook link` and `stephook doctor` warn when your page calls `stephook.init` without a site key, which would leave it with no journeys once they are published. The setup guide tells a coding agent to pass the key from the start.
