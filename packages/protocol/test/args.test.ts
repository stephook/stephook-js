import { describe, expect, it } from 'vitest';
import { collectArgs, collectResults, defineJourney } from '../src';
import { getQuote } from './fixtures';

const choice = (description: string, values: string[]) => ({
  type: 'string',
  description,
  enum: values,
});

describe('collectArgs', () => {
  it('gathers the fill and choose schemas of the demo quote', () => {
    expect(collectArgs(getQuote)).toEqual({
      type: 'object',
      properties: {
        'quote-zip': {
          type: 'string',
          pattern: '^\\d{5}$',
          title: 'ZIP code',
          description: 'ZIP code where the car is kept',
        },
        'vehicle-year': { type: 'string', description: "The car's model year, for example 2021" },
        'vehicle-make': choice("The car's make", ['Ford', 'Honda', 'Subaru', 'Tesla', 'Toyota']),
        'vehicle-model': { type: 'string', description: "The car's model" },
        'driver-dob': { type: 'string', format: 'date', description: 'Date of birth' },
        'driver-license-years': choice('Years licensed', ['0', '1-2', '3-5', '6+']),
        'history-accidents': choice('Accidents in the last 5 years', [
          'none',
          'one',
          'two-or-more',
        ]),
        'history-violations': choice('Violations in the last 3 years', ['none', 'some']),
      },
      required: [
        'quote-zip',
        'vehicle-year',
        'vehicle-make',
        'vehicle-model',
        'driver-dob',
        'driver-license-years',
        'history-accidents',
        'history-violations',
      ],
      additionalProperties: false,
    });
  });

  it('includes steps inside nested branches but never requires them', () => {
    const args = collectArgs(
      defineJourney({
        ...getQuote,
        steps: [
          {
            branch: [
              {
                when: { marker: 'a' },
                steps: [
                  {
                    branch: [
                      {
                        when: { marker: 'b' },
                        steps: [{ fill: 'deep', schema: {}, optional: true }],
                      },
                    ],
                  },
                  { choose: 'near', id: 'picked', schema: {} },
                ],
              },
            ],
          },
          { fill: 'after', schema: {} },
          { fill: 'maybe', schema: {}, optional: true },
        ],
      }),
    );
    expect(Object.keys(args.properties)).toEqual(['deep', 'picked', 'after', 'maybe']);
    expect(args.required).toEqual(['after']);
  });
});

describe('collectResults', () => {
  it('gathers the read steps of the demo quote, the branch one not required', () => {
    expect(collectResults(getQuote)).toEqual({
      type: 'object',
      properties: {
        'quote-total': { type: 'string', description: 'The monthly price, as the page shows it' },
      },
      required: [],
      additionalProperties: false,
    });
  });

  it('requires a read outside a branch, and returns a string without a schema', () => {
    const results = collectResults(
      defineJourney({
        ...getQuote,
        steps: [
          { click: 'go' },
          { read: 'total' },
          { read: 'count', id: 'items', schema: { type: 'integer' }, optional: true },
        ],
      }),
    );
    expect(results.properties).toEqual({ total: { type: 'string' }, items: { type: 'integer' } });
    expect(results.required).toEqual(['total']);
  });
});
