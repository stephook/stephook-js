import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { index: 'src/index.ts', sign: 'src/settings/sign.ts' },
  format: 'esm',
  platform: 'browser',
  fixedExtension: false,
  dts: true,
});
