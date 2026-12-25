# Roadmap

What we plan for the SDK, the command line and the journey format. The order can change, and we give
no dates. What has shipped is in the [changelog](https://docs.stephook.com/changelog/).

## Now

- **Write a journey by answering questions.** Your coding agent can already write one with the command
  line, with no account. Next, the terminal asks you, step by step.
- **Recorded runs with real agents.** We run named agents against our examples and publish what
  happened, with the version and the date.

## Next

- **A React binding.** Start the SDK and listen to events the way React apps expect. The markers stay
  the same.
- **Version 1.0.** After the first production sites have run on 0.x and the journey format has stopped
  changing.
- **More tested examples,** for the frameworks `stephook init` already knows.

## Later

- **An ESLint plugin** that catches marker mistakes while you type.
- **Export a journey as a state machine,** to draw or inspect it in other tools.

## Not planned

- **A step that runs your code.** A journey does only what a person could do on the page.
- **Anything added to your page.** No widgets, dialogs or hidden text for agents.
- **CSS selectors in place of markers.** They break when a page is restyled.
- **An agent runner.** Test with Playwright, or with an agent you already use.

## Have a say

Open an [issue](https://github.com/stephook/stephook-js/issues) for a bug or a small change, and a
[discussion](https://github.com/stephook/stephook-js/discussions) for an idea. Issues marked
["good first issue"](https://github.com/stephook/stephook-js/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
are ready to pick up.
