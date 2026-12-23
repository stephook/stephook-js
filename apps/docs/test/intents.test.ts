import { readFileSync } from 'node:fs';
import { intents } from '@stephook/protocol';
import { expect, test } from 'vitest';
import { INTENTS_PAGE } from '../scripts/events-paths.mjs';
import { intentsPage } from '../scripts/intents.mjs';

const page = readFileSync(INTENTS_PAGE, 'utf8');

test('the intents page is the one generated from the list (run `pnpm --filter @stephook/docs intents`)', async () => {
  expect(page).toBe(await intentsPage(INTENTS_PAGE));
});

test('the intents page names every verb and object', () => {
  for (const intent of intents) {
    const [verb, object, ...kinds] = intent.split('.');
    expect(page).toContain(`| \`${verb}\``);
    if (object !== 'other') expect(page).toContain(`\`${verb}.${object}\``);
    for (const kind of kinds) expect(page).toContain(`\`${kind}\``);
  }
});
