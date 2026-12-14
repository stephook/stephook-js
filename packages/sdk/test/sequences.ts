/** Event sequences for the demo journeys, as a target would send them. */
import type { StepEvent } from '@stephook/protocol';
import buyPolicy from '../../protocol/test/fixtures/demo/buy-policy';
import chooseCover from '../../protocol/test/fixtures/demo/choose-cover';
import getQuote from '../../protocol/test/fixtures/demo/get-quote';

export { buyPolicy, chooseCover, getQuote };

const done = (step: string): StepEvent => ({ type: 'done', step });

/** The quote's steps up to the branch, every one done. */
export const quoteForm: StepEvent[] = [
  'quote-zip',
  'quote-start',
  'vehicle-year',
  'vehicle-make',
  'vehicle-model',
  'vehicle-next',
  'driver-dob',
  'driver-license-years',
  'driver-next',
  'history-accidents',
  'history-violations',
  'history-next',
].map(done);

export type Target = 'markup' | 'webmcp';

/**
 * What each target sends for a `read`. On `webmcp` the SDK reads the element and passes its
 * text; on `markup` the agent reads the page itself, and the step only records that it showed.
 */
export const read = (step: string, text: string, target: Target): StepEvent =>
  target === 'webmcp' ? { type: 'done', step, value: text } : { type: 'done', step };

export interface Scenario {
  name: string;
  journey: typeof getQuote;
  events: (target: Target) => StepEvent[];
  /** The state the run ends in. */
  value: string;
}

export const scenarios: Scenario[] = [
  {
    name: 'a quote',
    journey: getQuote,
    events: (target) => [
      ...quoteForm,
      { type: 'seen', step: 'branch-quote-total', markers: ['quote-total'] },
      read('quote-total', ' $82.10 ', target),
      { type: 'goal.met', report: { plan: 'standard' } },
    ],
    value: 'succeeded',
  },
  {
    name: 'a quote that fails on the server',
    journey: getQuote,
    events: () => [
      ...quoteForm,
      { type: 'seen', step: 'branch-quote-total', markers: ['quote-error'] },
      done('quote-failed'),
    ],
    value: 'handed_over',
  },
  {
    name: 'a step that errors',
    journey: getQuote,
    events: () => [done('quote-zip'), { type: 'error', step: 'quote-start', code: 'not_visible' }],
    value: 'failed',
  },
  {
    name: 'a purchase the person declines',
    journey: buyPolicy,
    events: () => [
      ...[
        'checkout-first-name',
        'checkout-last-name',
        'checkout-email',
        'checkout-phone',
        'checkout-start-date',
        'checkout-plan',
      ].map(done),
      { type: 'decline', step: 'buy-policy' },
    ],
    value: 'person_declined',
  },
  {
    name: 'a purchase handed to the person to pay',
    journey: buyPolicy,
    events: () => [
      ...[
        'checkout-first-name',
        'checkout-last-name',
        'checkout-email',
        'checkout-phone',
        'checkout-start-date',
        'checkout-plan',
      ].map(done),
      { type: 'approve', step: 'buy-policy' },
      done('card-details'),
    ],
    value: 'handed_over',
  },
  {
    name: 'a visit that ends mid-journey',
    journey: chooseCover,
    events: () => [{ type: 'abandon' }],
    value: 'abandoned',
  },
  {
    name: 'a goal whose response is an error',
    journey: getQuote,
    events: () => [...quoteForm, { type: 'goal.failed' }],
    value: 'wrong_outcome',
  },
];
