import { expect, it } from 'vitest';
import type { JourneyData } from '../src';
import { journeyLines } from '../src/sentences';

it('says every kind of step in a sentence', () => {
  const journey: JourneyData = {
    id: 'buy-cover',
    intent: 'create.order',
    goal: {
      start: { marker: 'cover-form' },
      done: { response: { url: '/api/orders', method: 'POST', status: 201 } },
    },
    steps: [
      { fill: 'day', schema: { type: 'string', format: 'date' } },
      { fill: 'people', schema: { type: 'integer', minimum: 1, maximum: 8 }, optional: true },
      { fill: 'phone', schema: { type: 'string' }, variable: 'phone' },
      { choose: 'service', schema: { type: 'string', enum: ['tyres', 'full-service'] } },
      { choose: 'plan', schema: { type: 'string' }, from: 'plans' },
      { click: { key: 'plan-row', value: 'basic' } },
      { id: 'details', waitFor: { url: '/book/details' } },
      {
        branch: [
          { when: { marker: 'plan-list' }, steps: [{ waitFor: 'plan-list' }, { click: 'next' }] },
          { when: { marker: 'no-cover' }, steps: [{ read: 'no-cover' }] },
        ],
      },
      { confirm: 'buy', level: 'passkey' },
      { confirm: 'pay', level: 'out-of-band', approved: 'paid' },
      { confirm: 'accept' },
    ],
  } as never;
  expect(journeyLines(journey).join('\n')).toMatchInlineSnapshot(`
    "1. Fills in day: a date.
    2. Fills in people, if a value is given: a whole number from 1 to 8.
    3. Fills in phone with what the site knows as {{phone}}.
    4. Chooses service: tyres or full-service.
    5. Chooses plan: an item of the catalog plans.
    6. Presses plan-row "basic".
    7. Waits for the page /book/details.
    8. Depends on what the page shows:
       If plan-list shows:
         1. Waits until plan-list shows.
         2. Presses next.
       If no-cover shows:
         1. Reads no-cover.
    9. Stops at buy. The visitor confirms there, with a passkey.
    10. Stops at pay. The visitor approves somewhere else, and then paid shows.
    11. Stops at accept. The visitor confirms there.
    Done when the server answers POST /api/orders with 201."
  `);
});
