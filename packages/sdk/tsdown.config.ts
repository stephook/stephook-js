import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsdown';
import { inlineScript } from './inline-script.ts';

const stub = (file: string) => fileURLToPath(new URL(`./src/script/${file}`, import.meta.url));

export default defineConfig([
  {
    // Each entry point is its own set of files, so a page bundle never pulls in server code.
    entry: {
      index: 'src/index.ts',
      browser: 'src/browser.ts',
      dev: 'src/dev.ts',
      server: 'src/server.ts',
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
    alias: {
      '@w3c/webmcp-polyfill/auto': stub('polyfill.ts'),
      '@stephook/protocol/validate': stub('validate.ts'),
    },
    outputOptions: { codeSplitting: false, entryFileNames: '[name].global.js', comments: false },
  },
]);
