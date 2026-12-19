# Docs site

The source of docs.stephook.com, built with [Astro Starlight](https://starlight.astro.build).

```sh
pnpm --filter @stephook/docs... build   # builds the packages the docs use, then the site
pnpm --filter @stephook/docs dev        # drafts included
```

- **Pages** are in `src/content/docs`, one folder per section. A new page appears in the sidebar by
  itself; `sidebar.order` places it. The sections themselves are listed in `src/sections.mjs`.
- **Drafts.** A page for something that hasn't shipped has `draft: true` in its front matter. It shows
  in `dev` and is left out of the production build.
- **Code samples** are files in `src/samples`, imported into pages with `?raw`. A page never holds
  TypeScript or JavaScript inline. CI type-checks every sample, validates each `*.journey.json` as a
  journey, and fails on a sample no page shows.
- **Checks.** The build fails on a broken internal link or anchor. Vale checks the vocabulary
  (`.vale.ini`, rules in `.vale/styles`): say "journey", "catalog", "brief", "the observer" and "the WebMCP adapter"; pages
  for product teams say "action". To run it, install [Vale](https://vale.sh) and run
  `vale apps/docs/src/content/docs` from the repository root.
- **Same-PR rule.** A pull request that changes `packages/*/src` or `packages/*/schema` needs a change
  under `apps/docs/src/content/docs` or `apps/docs/src/samples`, or the `no-docs-needed` label.
- **Brand** colours and fonts are in `src/styles/tokens.css`.
- **For coding agents.** The build publishes `/llms.txt`, `/llms-full.txt` (from `starlight-llms-txt`)
  and a Markdown copy of every page at its address plus `.md` (`src/pages/[...slug].md.ts`). Each page
  has a "Copy for your agent" button. A sample imported with `?raw` is written out in the Markdown copy.
- **Generated reference.** `pnpm generate` writes the format pages (`reference/schema`) from the
  JSON Schemas in `@stephook/protocol`; `starlight-typedoc` writes the API reference
  (`reference/api-*`) from each package's types. Both run in `dev`, `build` and `typecheck`, both are
  git-ignored, and neither is edited by hand. To change a page, change the type or schema.
