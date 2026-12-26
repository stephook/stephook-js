# @stephook/cli

The StepHook command line. With no account, it saves journeys as drafts on your machine and runs them
on your own page. With one, it links your site, uploads those drafts, reports the `data-stephook-key`
markers in your code, and fails CI when a live journey uses a marker your code no longer has. It needs
Node 22.18 or later and installs no other package.

```sh
npm i -D @stephook/cli
```

The command is `stephook`. To run it without installing, use the short name: `npx stephook init`. The
[`stephook`](https://www.npmjs.com/package/stephook) package runs this one, at the same version.

To set StepHook up with your coding agent, ask it to run `npx stephook@latest guide` and follow it.

**[See how StepHook works, with an example to copy](https://github.com/stephook/stephook-js#readme)**,
or read about [every command](https://docs.stephook.com/cli/).

In preview: 0.x, and may change before 1.0. Apache-2.0.
