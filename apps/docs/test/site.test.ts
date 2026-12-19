import { existsSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { sections } from '../src/sections.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const built = (route: string) => existsSync(`${root}dist/${route}/index.html`);

// Reads the production build, which the test task runs first.
test.each(sections)('$label has a published page', ({ directory }) => {
  expect(built(directory)).toBe(true);
});

test('drafts are left out of the build', () => {
  const pages = globSync('**/*.{md,mdx}', { cwd: `${root}src/content/docs` });
  const drafts = pages.filter((page) =>
    /^draft: true$/m.test(readFileSync(`${root}src/content/docs/${page}`, 'utf8')),
  );
  expect(drafts.filter((page) => built(page.replace(/\.mdx?$/, '')))).toEqual([]);
});

// The reference pages are generated, so a field added to a schema appears with no hand edit.
test.each(['journey', 'settings'])('the %s format page lists every top-level field', (name) => {
  const schema = JSON.parse(
    readFileSync(`${root}../../packages/protocol/schema/${name}.v0.json`, 'utf8'),
  ) as { properties: Record<string, unknown> };
  const html = readFileSync(`${root}dist/reference/schema/${name}/index.html`, 'utf8');
  for (const field of Object.keys(schema.properties)) expect(html).toContain(field);
});

test('the API reference is generated for each package', () => {
  for (const api of ['api-protocol', 'api-sdk']) {
    expect(globSync(`reference/${api}/**/index.html`, { cwd: `${root}dist` })).not.toHaveLength(0);
  }
});
