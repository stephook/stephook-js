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

describe('the settings client', () => {
  it('keeps the signature check and its keys in a chunk of their own', async () => {
    const { output } = await build({
      input: new URL('../src/settings/index.ts', import.meta.url).pathname,
      write: false,
      output: { format: 'esm', minify: true },
    });
    const chunks = output.filter((each) => each.type === 'chunk');
    const size = (code: string) => gzipSync(code).length;
    for (const { name, code } of chunks) console.info(`settings ${name}: ${size(code)} gzipped`);

    const entry = chunks.find((each) => each.isEntry)!;
    expect(entry.imports).toEqual([]);
    expect(entry.moduleIds.join()).not.toMatch(/verify|keys/);
    expect(chunks.map((each) => each.name)).toContain('verify');
    expect(size(entry.code)).toBeLessThanOrEqual(1.5 * 1024);
  });
});
