import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    validate: 'src/validate/index.ts',
    // Not in `exports`. A file of its own, so that a page's bundler can leave the converter out:
    // it is a library schema's way to JSON Schema, and a page only ever gets JSON Schema.
    convert: 'src/data.ts',
    // The same for what only the validator and tools use. In a file with what a page loads, a page
    // would load them too.
    path: 'src/path.ts',
    intent: 'src/intent.ts',
  },
  format: 'esm',
  platform: 'neutral',
  fixedExtension: false,
  dts: true,
});
