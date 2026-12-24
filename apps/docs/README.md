# Docs site

The developer half of docs.stephook.com, built with [Astro Starlight](https://starlight.astro.build).
The product half, `/product-teams/`, is the dashboard's guides. They are built and published with the
dashboard, from a repository that isn't public. Readers see one site: both halves use
[`apps/docs-theme`](../docs-theme) for the look, the tabs and a search that reads both indexes.

```sh
pnpm --filter @stephook/docs... build   # builds the packages the docs use, then the site
pnpm --filter @stephook/docs dev        # drafts included
```

- **Pages** are in `src/content/docs`, one folder per section. A new page appears in the sidebar by
  itself; `sidebar.order` places it. The sections themselves are listed in `src/sections.mjs`.
- **Links to the product half** start with `/product-teams/`. The build skips them;
  `pnpm --filter @stephook/docs check:links` checks them against the live site, and CI runs it.
- **Drafts.** A page for something that hasn't shipped has `draft: true` in its front matter. It shows
  in `dev` and is left out of the production build.
- **Code samples** are files in `src/samples`, imported into pages with `?raw`. A page never holds
  TypeScript or JavaScript inline. CI type-checks every sample, validates each `*.journey.json` as a
  journey, and fails on a sample no page shows.
- **Checks.** The build fails on a broken internal link or anchor. Vale checks the vocabulary
  (`.vale.ini`, rules in `.vale/styles`): say "journey", "catalog", "brief", "the observer" and "the WebMCP adapter".
  To run it, install [Vale](https://vale.sh) and run
  `vale apps/docs/src/content/docs` from the repository root.
- **Same-PR rule.** A pull request that changes `packages/*/src` or `packages/*/schema` needs a change
  under `apps/docs/src/content/docs` or `apps/docs/src/samples`, or the `no-docs-needed` label.
- **Brand** colours and fonts are in `apps/docs-theme/styles/tokens.css`.
- **Analytics** (`apps/docs-theme/analytics`) counts page views with PostHog, and asks first where the law
  wants a yes. It is off while `posthogKey` is empty, and always on your machine unless you build with
  `PUBLIC_POSTHOG_KEY`.
- **For coding agents.** The build publishes `/llms.txt`, `/llms-full.txt` (from `starlight-llms-txt`)
  and a Markdown copy of every page at its address plus `.md` (`apps/docs-theme/markdown-route.ts`). Each page
  has a "Copy for your agent" button. A sample imported with `?raw` is written out in the Markdown copy.

## Generated reference

- **API reference** (`/api/`): `starlight-typedoc` writes it from the built types of `@stephook/sdk` (each entry point) and `@stephook/protocol` while the site builds. The pages are not committed. Build the packages first (`pnpm build` does).
- **Events**, **Intents** and **Journey format**: generated from the published JSON Schemas and committed. A test fails when a page is out of date; run `pnpm --filter @stephook/docs events`, `intents` or `journey-format`.
