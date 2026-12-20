import { defineConfig } from 'tsdown';

export default defineConfig({
  // `reference` is not a public entry: the docs read it to write the CLI reference.
  entry: { cli: 'src/cli.ts', reference: 'src/reference.ts' },
  format: 'esm',
  platform: 'node',
  fixedExtension: false,
  dts: false,
  // Nothing at run time but Node itself, so `npx stephook` installs one package.
  deps: { alwaysBundle: [/.*/] },
  outputOptions: { banner: '#!/usr/bin/env node' },
});
