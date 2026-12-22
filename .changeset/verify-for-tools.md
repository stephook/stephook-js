---
'@stephook/sdk': minor
---

`@stephook/sdk/sign` now also exports `verifyBundle` and `verifyFlags`, the checks a page runs on a signed bundle and on the global flag, so whoever signs can test that a page accepts what they write. An ES256 signature is the 64 bytes `r || s`; the same signature in DER, as AWS KMS returns it, is rejected as `bad_signature`.
