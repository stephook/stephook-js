# stephook

The StepHook command line. Sign in, link your site, register your markers and pull its published journeys for local work
and CI.

Pre-release: commands and files may change before 1.0.

```sh
npx stephook init     # installs the SDK and writes stephook.config.ts
npx stephook login    # sign in or sign up in your browser; adds your first site
npx stephook link     # writes the site key into stephook.config.ts
npx stephook register # reports the data-stephook-key markers in your code
npx stephook pull     # writes the published journeys to .stephook/bundle.json
npx stephook check    # fails when a live journey uses a marker your code lacks
npx stephook dev      # serves the pulled journeys and briefs on localhost
npx stephook brief    # prints a brief as your site serves it
npx stephook doctor   # what is set up, safe to paste into an issue
npx stephook publish  # publishes the draft written in the dashboard
npx stephook rollback # <version>: makes an earlier version live again
npx stephook kill     # <journey id> or --site: switches it off; --undo switches it back on
npx stephook whoami
npx stephook logout
npx stephook telemetry # whether anonymous usage data is sent; enable or disable
```

Journeys are written in the StepHook dashboard, never in your repository, so no command uploads
one. `pull` is the only command that writes data, and pulled files are never committed. In CI, set
`STEPHOOK_TOKEN` to a site token from the dashboard. `publish`, `rollback` and `kill` need one with the
scope `publish`.

The CLI calls StepHook only when a command asks for it. It has no dependencies beyond Node 22.18 or
later.

The CLI can send anonymous usage data, though this version sends none yet: the command, the names
of its flags, how long it took and how it ended, and the CLI, Node and OS versions. Never paths,
code, keys, tokens or flag values. It is off in CI. Turn it off with `npx stephook telemetry
disable`, `STEPHOOK_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`. Every field is listed at
https://docs.stephook.com/cli/telemetry/.

Documentation: https://docs.stephook.com/cli/

## License

Apache-2.0
