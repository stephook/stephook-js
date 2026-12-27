/**
 * What each router fixture starts with: the SDK, and one journey offered as a tool.
 */
import { stephook } from '../../../src/browser';

export function startSdk() {
  const shop = window as unknown as { events: unknown[] };
  shop.events = [];
  stephook.on('event', (event) => shop.events.push(event));
  stephook.init({
    journeys: [
      {
        id: 'book-table',
        intent: 'create.reservation',
        tool: { name: 'book_table', description: 'Book a table.' },
        expose: ['webmcp'],
        start: '/book',
        goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
        steps: [{ fill: 'date', schema: { type: 'string' } }, { confirm: 'book' }],
      },
    ],
  });
}
