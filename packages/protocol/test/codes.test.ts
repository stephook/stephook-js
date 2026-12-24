import { describe, expect, it } from 'vitest';
import { toJourneyData } from '../src';
import {
  validateBundle,
  validateCatalog,
  validateEvent,
  validateJourney,
  validationCodes,
  type ValidationCode,
} from '../src/validate';
import { getQuote } from './fixtures';

type Found = [ValidationCode, ...(string | number)[]];

const first = { fill: 'zip', schema: { type: 'string' } };
const journey = (over: object) => validateJourney({ ...getQuote, ...over });
const steps = (...list: unknown[]) => journey({ steps: [first, ...list] });
const linked = { expose: ['url'], start: '/quote', tool: { name: 'a', description: 'b' } };

const bundle = (over: object) =>
  validateBundle({
    site: 'use1_abc123',
    environment: 'production',
    version: 1,
    configHash: '0'.repeat(64),
    publishedAt: '2026-12-14T12:00:00Z',
    journeys: [toJourneyData(getQuote)],
    catalogs: [],
    briefs: [],
    settings: { journeys: {} },
    killed: { site: false, journeys: [] },
    ...over,
  });

const found = (result: { ok: boolean; errors?: unknown; warnings?: unknown }) =>
  ((result.ok ? result.warnings : result.errors) as { code: string; at: unknown[] }[]).map(
    ({ code, at }) => [code, ...at],
  );

/** Every code a journey's own check gives, with the place it gives it for. */
const cases: [ReturnType<typeof validateJourney>, Found][] = [
  [journey({ intent: undefined }), ['missing_field', 'intent']],
  [journey({ extra: 1 }), ['unknown_field']],
  [journey({ id: 'Get Quote' }), ['invalid_value', 'id']],
  [steps({ press: 'go' }), ['step_kind', 'steps', 1]],
  [steps({ click: '#go' }), ['invalid_marker', 'steps', 1, 'click']],
  [steps({ click: { key: 'Go!' } }), ['invalid_marker', 'steps', 1, 'click', 'key']],
  [
    steps({ fill: 'age', schema: { type: 'whole' } }),
    ['invalid_schema', 'steps', 1, 'schema', 'type'],
  ],
  [steps({ click: '2nd' }), ['needs_id', 'steps', 1]],
  [
    steps({ branch: [{ when: { marker: 'x' }, steps: [{ click: 'zip' }] }] }),
    ['duplicate', 'steps', 1, 'branch', 0, 'steps', 0],
  ],
  [steps({ click: 'completed' }), ['reserved_id', 'steps', 1]],
  [journey({ expose: ['url'], start: '/quote', tool: undefined }), ['needs_tool', 'tool']],
  [journey({ ...linked, start: undefined }), ['needs_start', 'start']],
  [
    journey({ ...linked, intent: 'create.appointment', steps: [first, { click: 'go' }] }),
    ['needs_confirm', 'steps'],
  ],
  [journey({ steps: [{ confirm: 'send' }] }), ['needs_action', 'steps']],
  [
    steps({ confirm: 'pay', level: 'passkey', required: false }),
    ['confirm_level', 'steps', 1, 'required'],
  ],
  [steps({ confirm: 'pay', level: 'out-of-band' }), ['no_approved_marker', 'steps', 1]],
  [
    journey({ ...linked, intent: 'pay.order', steps: [first, { confirm: 'pay' }] }),
    ['sensitive_link', 'steps'],
  ],
  [steps({ ...first, id: 'b', override: true }), ['invalid_variable', 'steps', 1, 'override']],
  [
    journey({ intent: 'pay.order', steps: [{ ...first, variable: 'zip', override: true }] }),
    ['sensitive_override', 'steps', 0, 'override'],
  ],
];

describe('the code and place of a problem', () => {
  it.each(cases)('is given (%#)', (result, expected) => {
    expect(found(result)).toEqual([expected]);
  });

  it('covers every code but the one only a bundle gives', () => {
    const given = new Set<string>(cases.map(([, [code]]) => code));
    expect(validationCodes.filter((code) => !given.has(code))).toEqual(['unknown_reference']);
  });

  it("puts a journey's problems at its place in the bundle", () => {
    const bad = { ...toJourneyData(getQuote), steps: [first, { press: 'go' }] };
    expect(found(bundle({ journeys: [bad] }))).toEqual([['step_kind', 'journeys', 0, 'steps', 1]]);
  });

  it('gives a brief its own rules as codes', () => {
    const brief = { slug: 'a', title: 'A', summary: 'You must buy.', journeys: ['nope'] };
    expect(found(bundle({ briefs: [brief] }))).toEqual([
      ['command', 'briefs', 0, 'summary'],
      ['unknown_journey', 'briefs', 0, 'journeys', 0],
    ]);
  });

  it('keeps an id that is awkward as text whole', () => {
    const set = { confirm: { '1st-visit': { required: false } } };
    // The settings' own shape refuses the id: the place still names it.
    const [problem] = found(bundle({ settings: { journeys: { 'get-quote': set } } }));
    expect(problem!.slice(1)).toEqual([
      'settings',
      'journeys',
      'get-quote',
      'confirm',
      '1st-visit',
    ]);
  });

  it('names what settings lead to nothing', () => {
    expect(found(bundle({ killed: { site: false, journeys: ['nope'] } }))).toEqual([
      ['unknown_reference', 'killed', 'journeys', 0],
    ]);
    const experiment = { variants: ['a', 'b'] };
    expect(found(bundle({ settings: { journeys: { 'get-quote': { experiment } } } }))).toEqual(
      [0, 1].map((index) => [
        ...['unknown_reference', 'settings', 'journeys', 'get-quote', 'experiment', 'variants'],
        index,
      ]),
    );
  });

  it('is there for a catalog and an event', () => {
    expect(found(validateCatalog({ id: 'a', url: 'x' }))).toEqual([
      ['invalid_value', 'url'],
      ['missing_field', 'key'],
    ]);
    expect(found(validateEvent({ type: 'run_started' }))).toContainEqual([
      'missing_field',
      'journeyId',
    ]);
  });
});
