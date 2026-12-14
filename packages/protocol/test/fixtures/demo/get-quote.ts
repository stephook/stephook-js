/** The demo car insurer's quote: five pages, ending in a price or a handover. */
import { defineJourney } from '../../../src';

const text = (description: string, values?: string[]) => ({
  type: 'string' as const,
  description,
  ...(values && { enum: values }),
});

export default defineJourney({
  id: 'get-quote',
  intent: 'check.quote',
  description: 'Get a car insurance quote',
  goal: {
    start: { marker: 'quote-start-form' },
    done: {
      response: {
        url: '/api/quotes',
        method: 'POST',
        status: 201,
        match: { path: 'quoteId', exists: true },
        report: ['plan'],
      },
    },
  },
  steps: [
    {
      fill: 'quote-zip',
      schema: {
        type: 'string',
        pattern: '^\\d{5}$',
        title: 'ZIP code',
        description: 'ZIP code where the car is kept',
      },
    },
    { click: 'quote-start' },
    { choose: 'vehicle-year', schema: text("The car's model year, for example 2021") },
    {
      choose: 'vehicle-make',
      schema: text("The car's make", ['Ford', 'Honda', 'Subaru', 'Tesla', 'Toyota']),
    },
    // The models load after a make is chosen.
    { choose: 'vehicle-model', schema: text("The car's model"), timeout: 5000 },
    { click: 'quote-next', id: 'vehicle-next' },
    {
      fill: 'driver-dob',
      schema: { type: 'string', format: 'date', description: 'Date of birth' },
    },
    {
      choose: 'driver-license-years',
      schema: text('Years licensed', ['0', '1-2', '3-5', '6+']),
    },
    { click: 'quote-next', id: 'driver-next' },
    {
      choose: 'history-accidents',
      schema: text('Accidents in the last 5 years', ['none', 'one', 'two-or-more']),
    },
    {
      choose: 'history-violations',
      schema: text('Violations in the last 3 years', ['none', 'some']),
    },
    { click: 'quote-next', id: 'history-next' },
    {
      branch: [
        {
          when: { marker: 'quote-total' },
          steps: [
            {
              read: 'quote-total',
              schema: { type: 'string', description: 'The monthly price, as the page shows it' },
            },
          ],
        },
        {
          when: { marker: 'quote-error' },
          steps: [
            {
              takeOver: 'quote-failed',
              text: {
                default: 'We could not get a quote. Please check your details.',
                webmcp: 'No quote was returned. Hand back to the person.',
              },
            },
          ],
        },
      ],
    },
  ],
});
