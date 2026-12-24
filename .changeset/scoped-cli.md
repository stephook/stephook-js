---
'@stephook/cli': minor
---

The CLI is now the package `@stephook/cli`, next to `@stephook/sdk` and `@stephook/protocol`. Before this version it was published as `stephook`.

You don't have to change anything. The command is still `stephook`, and the `stephook` package stays: it runs `@stephook/cli` at the same version, so `npx stephook` and an installed `stephook` work as before.
