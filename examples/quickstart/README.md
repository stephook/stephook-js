# Quickstart

The app that [Your first journey](https://docs.stephook.com/get-started/first-journey/) builds: a
Vite project with one form, "Book a visit". The docs page shows these files as they are, and CI
walks through the page's steps.

```sh
pnpm build                                               # the SDK and the CLI
pnpm --filter @stephook/example-quickstart test
```

`fixtures/bundle.json` is what `stephook pull` wrote for the journey the page describes. For your own
project the CLI keeps it in your home folder, never in the repository.
