# Examples

Four small apps show the same journey, "book a visit". Three show each way to load the SDK, and
`quickstart` is the one the docs build step by step. Each is
tested in CI on Chromium, Firefox and WebKit, with no model key and no network call to StepHook.

| Example                                | How it loads the SDK                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [html](html)                           | The script tag from jsDelivr, with a Subresource hash                                                                                 |
| [vite](vite)                           | `@stephook/sdk/browser` from npm, in a Vite app                                                                                       |
| [next](next)                           | `@stephook/sdk/browser` from npm, in a Next.js App Router app                                                                         |
| [quickstart](quickstart)               | `@stephook/sdk/browser` from npm: the finished app of the docs' [first journey](https://docs.stephook.com/get-started/first-journey/) |
| [brief-agent-check](brief-agent-check) | Not an app: a script that checks a brief with an existing headless agent. Needs a model key and is not run in CI                      |

Every app holds only the `data-stephook-key` markers on its elements, which developers own. No
example holds a journey: journeys are written in the StepHook dashboard and served in the site
bundle. The journey in each `fixtures/` folder is test data, loaded by the tests alone with
`provideJourneys` from `@stephook/sdk/testing`.
