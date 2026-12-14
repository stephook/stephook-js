import { describe, expect, it } from 'vitest';
import { listKeys } from '../src';
import { getQuote } from './fixtures';

describe('listKeys', () => {
  // Settings and results are keyed on these: a change here breaks stored data.
  it('pins the keys of the demo quote', () => {
    expect(listKeys(getQuote).map(({ key }) => key)).toMatchInlineSnapshot(`
      [
        "get-quote.description",
        "get-quote.title",
        "get-quote.quote-zip.label",
        "get-quote.quote-zip.description",
        "get-quote.vehicle-year.label",
        "get-quote.vehicle-year.description",
        "get-quote.vehicle-make.label",
        "get-quote.vehicle-make.description",
        "get-quote.vehicle-model.label",
        "get-quote.vehicle-model.description",
        "get-quote.driver-dob.label",
        "get-quote.driver-dob.description",
        "get-quote.driver-license-years.label",
        "get-quote.driver-license-years.description",
        "get-quote.history-accidents.label",
        "get-quote.history-accidents.description",
        "get-quote.history-violations.label",
        "get-quote.history-violations.description",
        "get-quote.quote-total.description",
        "get-quote.quote-failed.text",
      ]
    `);
  });

  it('gives each key its default', () => {
    const defaults = Object.fromEntries(listKeys(getQuote).map((k) => [k.key, k.default]));
    expect(defaults).toMatchObject({
      'get-quote.description': 'Get a car insurance quote',
      'get-quote.title': undefined,
      'get-quote.quote-zip.label': 'ZIP code',
      'get-quote.quote-zip.description': 'ZIP code where the car is kept',
      'get-quote.vehicle-year.label': undefined,
      'get-quote.quote-total.description': 'The monthly price, as the page shows it',
      'get-quote.quote-failed.text': {
        default: 'We could not get a quote. Please check your details.',
        webmcp: 'No quote was returned. Hand back to the person.',
      },
    });
  });
});
