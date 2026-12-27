import starlight from '@astrojs/starlight';
import { docsTheme, isOtherHalf } from '@stephook/docs-theme';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';
import starlightLlmsTxt from 'starlight-llms-txt';
import starlightTypeDoc from 'starlight-typedoc';
import { apiReference } from './src/api-reference.mjs';
import { sections } from './src/sections.mjs';

export default defineConfig({
  site: 'https://docs.stephook.com',
  integrations: [
    starlight({
      title: 'StepHook Docs',
      // The links validator fails the build on a broken internal link or anchor. The llms.txt
      // plugin writes llms.txt and llms-full.txt; every page also has a Markdown copy.
      plugins: [
        docsTheme(),
        starlightLinksValidator({ exclude: isOtherHalf('/') }),
        // The API reference: written at build time from each package's published types, in
        // `src/content/docs/api` (not committed). The sdk and protocol packages build first.
        ...apiReference.map((each) => starlightTypeDoc(each)),
        starlightLlmsTxt({
          projectName: 'StepHook',
          description:
            'StepHook lets a product team build tools for chatbots and AI agents out of the website they already have, and change them without a release.',
          optionalLinks: [
            {
              label: 'Product guides',
              url: 'https://docs.stephook.com/product-teams/llms.txt',
              description: 'the dashboard: building, publishing and improving journeys',
            },
          ],
        }),
      ],
      favicon: '/favicon.svg',
      editLink: { baseUrl: 'https://github.com/stephook/stephook-js/edit/main/apps/docs/' },
      sidebar: sections.map(({ label, directory }) => ({
        label,
        collapsed: true,
        items: [{ autogenerate: { directory } }],
      })),
    }),
  ],
});
