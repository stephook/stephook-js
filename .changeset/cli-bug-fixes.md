---
'@stephook/cli': patch
---

Fixes in the command line:

- A command whose output is piped into a reader that stops early, such as `stephook --help | head -1`, no longer ends with a stack trace.
- `stephook dev` no longer stops at a request such as `//`, and says why when it can't listen on a port.
- `stephook link` no longer writes the site key into a commented-out `siteKey` in your config.
- `stephook doctor --url` reads `*` and `$` in robots.txt rules as crawlers do, and `stephook doctor` says when Node is older than 22.18.
- A connection that drops while StepHook answers is reported as such, and a command named like a built-in, such as `constructor`, is an unknown command.
