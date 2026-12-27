import { defineJourney } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import { exampleArgs, promptFor } from '../src/dev/overlay';

const journey = defineJourney({
  id: 'book-visit',
  title: 'Book a visit',
  intent: 'create.appointment',
  expose: ['webmcp'],
  start: '/book',
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', examples: ['2027-03-01'] } },
    { choose: 'service', schema: { type: 'string', enum: ['cut', 'colour'] } },
    { fill: 'guests', schema: { type: 'integer' } },
    { fill: 'password', schema: { type: 'string', format: 'password' } },
    { confirm: 'book' },
  ],
});

describe('the overlay helpers', () => {
  it('start from each argument\u2019s example, choice or type', () => {
    expect(exampleArgs(journey)).toEqual({
      day: '2027-03-01',
      service: 'cut',
      guests: 1,
      password: '',
    });
  });

  it('write a prompt from fixed text and the journey\u2019s fields', () => {
    const prompt = promptFor(journey, { day: '2027-03-01' }, { toolName: 'book_visit' });
    expect(prompt).toContain('call the WebMCP tool book_visit to do this task: Book a visit.');
    expect(prompt).toContain('- day: "2027-03-01"');
    expect(prompt).toContain('I will confirm it myself on the page.');
  });
});
