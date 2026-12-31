/**
 * The API reference sections, one for each package, made from the built types of its entry points.
 * `starlight-typedoc` writes each one into `src/content/docs/<output>` while the site builds.
 */
import { resolve } from 'node:path';

const here = (path) => resolve(import.meta.dirname, path);
const types = (path) => here(`../../../packages/${path}`);

const options = {
  tsconfig: here('../tsconfig.api.json'),
  // The entry points are the published files, so the page shows what a user can import.
  skipErrorChecking: true,
  outputFileStrategy: 'modules',
  useHTMLAnchors: true,
  excludeInternal: true,
  excludePrivate: true,
  excludeExternals: true,
  readme: 'none',
  gitRevision: 'main',
  disableSources: true,
  sort: ['kind', 'alphabetical'],
};

export const apiReference = [
  {
    output: 'api/sdk',
    sidebar: { label: 'SDK entry points', collapsed: true },
    entryPoints: [
      types('sdk/dist/browser.d.ts'),
      types('sdk/dist/server.d.ts'),
      types('sdk/dist/testing.d.ts'),
      types('sdk/dist/sign.d.ts'),
    ],
    typeDoc: { ...options, entryPointStrategy: 'resolve' },
  },
  {
    output: 'api/protocol',
    sidebar: { label: 'Protocol', collapsed: true },
    entryPoints: [types('protocol/dist/index.d.ts'), types('protocol/dist/validate.d.ts')],
    typeDoc: { ...options, entryPointStrategy: 'resolve' },
  },
];
