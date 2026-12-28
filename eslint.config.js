import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.turbo/**',
      '**/.astro/**',
      '**/.next/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // A throwaway page script and its Node tools, outside any package.
    files: ['spikes/**/*.{js,mjs}'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'window',
          'document',
          'navigator',
          'location',
          'performance',
          'addEventListener',
          'HTMLElement',
          'URLSearchParams',
          'URL',
          'Event',
          'console',
          'process',
        ].map((name) => [name, 'readonly']),
      ),
    },
  },
  {
    files: ['**/scripts/**/*.mjs', 'examples/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly' } },
  },
  {
    files: ['scripts/agent-setup/*.mjs'],
    languageOptions: {
      globals: Object.fromEntries(
        ['AbortController', 'AbortSignal', 'fetch', 'setTimeout', 'structuredClone'].map((name) => [
          name,
          'readonly',
        ]),
      ),
    },
  },
  {
    files: ['apps/docs-theme/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', URL: 'readonly', fetch: 'readonly' },
    },
  },
  {
    files: ['apps/docs/src/samples/connect/*.js'],
    languageOptions: { globals: { fetch: 'readonly' } },
  },
  {
    // A page's own script, in a browser.
    files: ['examples/html/app.js', 'scripts/agent-setup/app/*.js'],
    languageOptions: { globals: { document: 'readonly', setTimeout: 'readonly' } },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Protocols change. Only the file that adapts one may name its API.
    files: ['packages/sdk/src/**/*.ts'],
    ignores: ['packages/sdk/src/adapters/webmcp/connection.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "Identifier[name='modelContext'], Literal[value='modelContext']",
          message: 'Only src/adapters/webmcp/connection.ts names the WebMCP API.',
        },
      ],
    },
  },
);
