---
'@stephook/protocol': minor
'@stephook/sdk': minor
---

The settings file, which changes what agents see without a release. `@stephook/protocol` has its
types, `settings.v0.json` and `validateSettings`. `@stephook/sdk/sign` has `createSettingsKeys` and
`signSettings`, which signs with ES256 and ML-DSA-65. Every page checks ES256, and a browser with
native ML-DSA-65 requires that signature too.
