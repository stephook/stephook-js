import { readFileSync } from 'node:fs';
import { briefBannedPhrases, briefRules } from '@stephook/protocol';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/content/docs/reference/briefs.md');
const format = read('../../../packages/protocol/FORMAT.md');
/** The text the generator's own test holds it to. */
const sample = read('../../../packages/protocol/test/briefs/two-journeys.md');

test('the sample brief on the page and in FORMAT.md is what the generator writes', () => {
  expect(page).toContain(sample);
  expect(format).toContain(sample);
});

test('the page names every rule and every refused phrase', () => {
  for (const rule of briefRules) expect(page).toContain(`\`${rule}\``);
  for (const phrase of briefBannedPhrases) expect(page).toContain(`"${phrase}"`);
});
