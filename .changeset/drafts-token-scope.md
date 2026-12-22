---
'stephook': patch
---

The setup guide for coding agents asks for a site token with scope `drafts` for the CI job. A `read`
token now pulls only what is published, and `stephook pull --drafts` needs `drafts` or `publish`. A
sign-in from `stephook login` lasts 30 days and can no longer do what only an admin does in the
dashboard, apart from adding a site.
