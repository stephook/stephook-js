import { readFileSync } from 'node:fs';
import { settingsSchema } from '@stephook/protocol/validate';
import { expect, test } from 'vitest';

const page = readFileSync(
  new URL('../src/content/docs/reference/settings-format.md', import.meta.url),
  'utf8',
);
const blocks = [...page.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => json!);

test('the page has examples', () => {
  expect(blocks.length).toBeGreaterThan(0);
});

test.each(blocks)('settings example %# is valid', (json) => {
  expect(settingsSchema.safeParse(JSON.parse(json))).toMatchObject({ success: true });
});
