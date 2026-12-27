# @stephook/sdk

The StepHook SDK. It runs the journeys your product team builds in StepHook on your real page, so
chatbots and AI agents can use them as tools, through the same controls people use. You mark your
elements with `data-stephook` and start the SDK with your site key. Your own chatbot gets the tools
from `stephook.tools()`, with no WebMCP. It also has a helper that serves your briefs from your
server, and one that tests journeys with Playwright.

```sh
npm i @stephook/sdk
```

**[See how it works, with an example to copy](https://github.com/stephook/stephook-js#readme).** For
the detail, read
[how the SDK works inside](https://github.com/stephook/stephook-js/blob/main/packages/sdk/ARCHITECTURE.md).

In preview: 0.x, and may change before 1.0. Apache-2.0.
