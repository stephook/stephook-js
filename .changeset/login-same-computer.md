---
'@stephook/cli': minor
---

`stephook login` and the MCP server's `login` tool sign in through the browser on the same computer, with no code to compare or type. Over SSH, in a container or in a cloud workspace, or with `--device-code`, you type a code on StepHook's page. The address no longer holds the code, so nobody can send you a link that signs their computer in as you.
