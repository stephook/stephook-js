import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';
import starlightLlmsTxt from 'starlight-llms-txt';
import { createStarlightTypeDocPlugin } from 'starlight-typedoc';
import { sections } from './src/sections.mjs';

// API reference, generated from each package's types at build time.
const [protocolApi] = createStarlightTypeDocPlugin();
const [sdkApi] = createStarlightTypeDocPlugin();
const api = (entryPoints, directory) => ({
  entryPoints,
  tsconfig: `../../packages/${directory}/tsconfig.json`,
  output: `reference/api-${directory}`,
  sidebar: { label: `@stephook/${directory}`, collapsed: true, autogenerate: true },
  typeDoc: { excludePrivate: true, excludeInternal: true, readme: 'none' },
});

export default defineConfig({
  site: 'https://docs.stephook.com',
  integrations: [
    starlight({
      title: 'StepHook Docs',
      // The links validator fails the build on a broken internal link or anchor. The llms.txt
      // plugin writes llms.txt and llms-full.txt; every page also has a Markdown copy.
      plugins: [
        // TypeDoc links each entry point to a README page it doesn't write.
        starlightLinksValidator({ exclude: ['/reference/api-*/**/readme/'] }),
        starlightLlmsTxt({
          projectName: 'StepHook',
          description:
            'StepHook lets a site describe the tasks people do there as journeys, so AI agents can do them through the page.',
        }),
        protocolApi(
          api(
            [
              '../../packages/protocol/src/index.ts',
              '../../packages/protocol/src/validate/index.ts',
            ],
            'protocol',
          ),
        ),
        sdkApi(
          api(
            ['../../packages/sdk/src/index.ts', '../../packages/sdk/src/settings/sign.ts'],
            'sdk',
          ),
        ),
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
