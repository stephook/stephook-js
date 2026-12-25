---
'@stephook/cli': patch
---

`stephook doctor --url` now reads the site's `Content-Security-Policy` and warns when `connect-src` (or `default-src`, when there is no `connect-src`) leaves out `https://cdn.stephook.com` or `https://e.stephook.com`, naming what is missing and what that stops.
