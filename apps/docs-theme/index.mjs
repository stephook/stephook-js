import { halfOf, halves } from './halves.mjs';

const own = (path) => `@stephook/docs-theme/${path}`;

/**
 * The Starlight plugin both halves of the docs use: colours and fonts, the Developers and Product
 * tabs, one search over both halves, and a Markdown copy of every page for coding agents.
 */
export function docsTheme() {
  return {
    name: 'stephook-docs-theme',
    hooks: {
      'config:setup'({ astroConfig, config, updateConfig, addIntegration, addRouteMiddleware }) {
        const half = halfOf(astroConfig.base);
        updateConfig({
          logo: {
            light: own('assets/logo-light.svg'),
            dark: own('assets/logo-dark.svg'),
            alt: 'StepHook Docs',
            replacesTitle: true,
          },
          // The developer half serves these for both.
          head: [
            ...(config.head ?? []),
            { tag: 'link', attrs: { rel: 'icon', href: '/favicon.ico', sizes: '48x48' } },
            { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon-180.png' } },
          ],
          social: [
            { icon: 'github', label: 'GitHub', href: 'https://github.com/stephook/stephook-js' },
          ],
          pagination: false,
          customCss: [own('styles/tokens.css'), own('styles/global.css')],
          components: {
            Footer: own('components/Footer.astro'),
            Header: own('components/Header.astro'),
            PageTitle: own('components/PageTitle.astro'),
          },
          // Each half builds its own index; the search box in the browser reads both.
          pagefind: {
            mergeIndex: halves
              .filter((each) => each !== half)
              .map(({ base }) => ({ bundlePath: `${base}pagefind/`, baseUrl: base })),
          },
        });
        addRouteMiddleware({ entrypoint: own('route-middleware.mjs') });
        addIntegration({
          name: 'stephook-docs-theme',
          hooks: {
            'astro:config:setup'({ injectRoute }) {
              injectRoute({ pattern: '/[...slug].md', entrypoint: own('markdown-route.ts') });
            },
          },
        });
      },
    },
  };
}

/**
 * For `starlight-links-validator`, which knows only its own build: skip a link to the other half.
 * `docs-check-links` checks those against the live site.
 */
export const isOtherHalf =
  (base) =>
  ({ link }) =>
    link.startsWith('/') && halfOf(link.replace(/[?#].*$/, '')) !== halfOf(base);
