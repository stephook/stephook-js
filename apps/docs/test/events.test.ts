import { readFileSync } from 'node:fs';
import { eventTypes } from '@stephook/protocol';
import { expect, test } from 'vitest';
import { eventsPage, retiredTypes, retiredWords } from '../scripts/events.mjs';
import { EVENT_FORMAT, EVENTS_PAGE } from '../scripts/events-paths.mjs';

const format = JSON.parse(readFileSync(EVENT_FORMAT, 'utf8')) as Record<string, unknown>;
const page = readFileSync(EVENTS_PAGE, 'utf8');

test('the events page is the one generated from the event format (run `pnpm --filter @stephook/docs events`)', async () => {
  expect(page).toBe(await eventsPage(format, EVENTS_PAGE));
});

test('the events page has a section for every type of event the SDK sends', () => {
  for (const type of eventTypes) {
    if (retiredTypes.includes(type)) expect(page).not.toContain(type);
    else expect(page).toContain(`## \`${type}\`\n`);
  }
});

test('the events page names every field of an event, with what it says', () => {
  const kinds = format.oneOf as {
    properties: Record<string, { description?: string; const?: string }>;
  }[];
  for (const kind of kinds) {
    if (retiredTypes.includes(kind.properties['type']!.const!)) continue;
    for (const [name, field] of Object.entries(kind.properties)) {
      if (name === 'type') continue;
      expect(page).toMatch(new RegExp(`\\| \`${name}\` +\\|`));
      if (field.description) expect(page).toContain(field.description.replace(retiredWords, ''));
    }
  }
});
