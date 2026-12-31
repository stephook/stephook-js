import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsdown';
import { inlineScript } from './inline-script.ts';

const scriptLoaders = fileURLToPath(new URL('./src/script/loaders.ts', import.meta.url));

export default defineConfig([
  {
    // Each entry point is its own set of files, so a page bundle never pulls in the overlay or the signing code.
    entry: {
      index: 'src/index.ts',
      browser: 'src/browser.ts',
      dev: 'src/dev.ts',
      sign: 'src/bundle/sign.ts',
    },
    format: 'esm',
    platform: 'browser',
    fixedExtension: false,
    // What a page loads is what is shipped: small, like the script tag.
    minify: true,
    dts: true,
    // The build script empties `dist` once, so neither build removes the other's files.
    clean: false,
  },
  {
    // A company's own server: Node, Bun, Deno or an edge host. It uses no API of one of them.
    entry: { server: 'src/server.ts' },
    format: 'esm',
    platform: 'neutral',
    fixedExtension: false,
    dts: true,
    clean: false,
  },
  {
    // The test helpers run in Node, under Playwright, and never in a page.
    entry: { testing: 'src/testing.ts' },
    format: 'esm',
    platform: 'node',
    fixedExtension: false,
    dts: true,
    clean: false,
    plugins: [inlineScript()],
  },
  {
    // The script tag: one self-contained file, so the tag's SRI hash covers every byte it runs.
    entry: { browser: 'src/script/index.ts' },
    format: 'iife',
    platform: 'browser',
    minify: true,
    dts: false,
    clean: false,
    deps: { alwaysBundle: [/.*/] },
    plugins: [
      {
        name: 'one-file',
        resolveId: (id: string) => (id.endsWith('/loaders') ? scriptLoaders : null),
      },
    ],
    outputOptions: { codeSplitting: false, entryFileNames: '[name].global.js', comments: false },
  },
]);
