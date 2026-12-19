import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateJourney } from '@stephook/protocol/validate';
import { expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(`${root}${file}`, 'utf8');

// The generated API reference holds TypeDoc's own code blocks.
const pages = globSync('src/content/docs/**/*.{md,mdx}', {
  cwd: root,
  exclude: (name) => name.startsWith('api-'),
});
const samples = globSync('src/samples/**/*.ts', { cwd: root });

// A journey shown in the docs is a file named *.journey.ts, so a broken one fails here.
const journeys = import.meta.glob<unknown>('../src/samples/**/*.journey.ts', {
  eager: true,
  import: 'default',
});

test('there are samples to check', () => {
  expect(samples).not.toHaveLength(0);
});

test.each(Object.entries(journeys))('%s is a valid journey', (_file, journey) => {
  expect(validateJourney(journey)).toMatchObject({ ok: true });
});

// `astro check` compiles every sample. This keeps pages from carrying code nothing compiles.
test('pages hold no inline TypeScript or JavaScript', () => {
  const inline = /^\s*```\s*(ts|tsx|typescript|js|jsx|javascript|mjs)\b/m;
  expect(pages.filter((page) => inline.test(read(page)))).toEqual([]);
});

test('every sample is shown on a page', () => {
  const text = pages.map((page) => read(page)).join('\n');
  const unused = samples.filter(
    (sample) => !text.includes(`samples/${sample.slice('src/samples/'.length)}?raw`),
  );
  expect(unused).toEqual([]);
});
