import { gzipSync } from 'node:zlib';
import { build } from 'rolldown';
import { describe, expect, it } from 'vitest';

/**
 * The compiler and interpreter ship on every page, inside the SDK core's budget of about 10 KB
 * gzipped. They get a fixed slice of it.
 */
const BUDGET = 3 * 1024;

describe('the statechart runtime', () => {
  it(`stays within ${BUDGET} bytes gzipped`, async () => {
    const bundle = await build({
      input: 'page',
      plugins: [
        {
          name: 'page',
          resolveId: (id) => (id === 'page' ? id : null),
          load: (id) =>
            id === 'page'
              ? `export { compileJourney } from '@stephook/protocol';
                 export { createMachine } from ${JSON.stringify(new URL('../src/engine/index.ts', import.meta.url).pathname)};`
              : null,
        },
      ],
      write: false,
      output: { format: 'esm', minify: true },
    });
    const code = bundle.output.map((chunk) => ('code' in chunk ? chunk.code : '')).join('');
    const size = gzipSync(code).length;
    console.info(`statechart runtime: ${code.length} bytes, ${size} gzipped`);
    expect(code).not.toContain('allIntents');
    expect(size).toBeLessThanOrEqual(BUDGET);
  });
});
