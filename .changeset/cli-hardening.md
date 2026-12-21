---
'stephook': patch
---

Security hardening from the December review. `stephook dev` answers only requests that name this machine (`localhost`, `127.0.0.1` or `[::1]`), so a page using DNS rebinding can't read the pulled bundle. The config search stops at the home folder and never runs a `stephook.config.ts` from a folder another user owns, such as `/tmp`. `stephook login` refuses a sign-in address on another origin than StepHook's, and opens addresses without a shell on Windows. Names and messages from StepHook are printed without control characters. On macOS the keychain is reached through `/usr/bin/security` by its full path.
