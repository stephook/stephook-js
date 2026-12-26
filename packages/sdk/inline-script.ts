import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const SUFFIX = '?script';
const PREFIX = '\0script:';

/**
 * `import code from './file?script'` gives the file as text: with what it imports, in one script
 * that sets `pageReader`. A test helper hands that text to the page. The build and the tests share
 * this, so both run the same code.
 */
export const inlineScript = () => ({
  name: 'inline-script',
  // Before a bundler looks for a file with that name.
  enforce: 'pre' as const,
  resolveId(source: string, importer: string | undefined) {
    if (!source.endsWith(SUFFIX) || importer === undefined) return null;
    return (
      PREFIX +
      fileURLToPath(new URL(`${source.slice(0, -SUFFIX.length)}.ts`, pathToFileURL(importer)))
    );
  },
  async load(id: string) {
    if (!id.startsWith(PREFIX)) return null;
    const { output } = await build({
      input: id.slice(PREFIX.length),
      platform: 'browser',
      write: false,
      output: {
        format: 'iife',
        name: 'pageReader',
        codeSplitting: false,
        minify: true,
        comments: false,
      },
    });
    return { code: `export default ${JSON.stringify(output[0].code)};`, moduleType: 'js' as const };
  },
});
