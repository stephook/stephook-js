import starlight from '@astrojs/starlight';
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
        starlightLinksValidator(),
        // The API reference: written at build time from each package's published types, in
        // `src/content/docs/api` (not committed). The sdk and protocol packages build first.
        ...apiReference.map((each) => starlightTypeDoc(each)),
        starlightLlmsTxt({
          projectName: 'StepHook',
          description:
            'StepHook lets a site describe the tasks people do there as journeys, so AI agents can do them through the page.',
        }),
      ],
      logo: {
        light: './src/assets/logo-light.svg',
        dark: './src/assets/logo-dark.svg',
        alt: 'StepHook Docs',
        replacesTitle: true,
      },
      favicon: '/favicon.svg',
      head: [
        { tag: 'link', attrs: { rel: 'icon', href: '/favicon.ico', sizes: '48x48' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon-180.png' } },
      ],
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/stephook/stephook-js' },
      ],
      editLink: { baseUrl: 'https://github.com/stephook/stephook-js/edit/main/apps/docs/' },
      pagination: false,
      customCss: ['./src/styles/tokens.css', './src/styles/global.css'],
      components: {
        Footer: './src/components/Footer.astro',
        Header: './src/components/Header.astro',
        PageTitle: './src/components/PageTitle.astro',
      },
      sidebar: sections.map(({ label, directory }) => ({
        label,
        collapsed: true,
        items: [{ autogenerate: { directory } }],
      })),
    }),
  ],
});
