import { describe, expect, it } from 'vitest';
import {
  exposeOf,
  isLoopback,
  isSecret,
  isStopped,
  markersOf,
  originOf,
  type JourneyData,
  type Settings,
} from '../src';

const journey: JourneyData = {
  id: 'book-visit',
  intent: 'create.appointment',
  expose: ['url'],
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: { key: 'day', value: 'first' }, schema: { type: 'string' } },
    {
      branch: [
        { when: { marker: 'slots' }, steps: [{ click: 'slot' }] },
        { when: { marker: 'waitlist' }, steps: [{ click: 'join' }] },
      ],
    },
    { id: 'page', waitFor: { url: '/confirm' } },
    { confirm: 'send', level: 'out-of-band', approved: 'approved-note' },
  ],
};
const on = { killed: { site: false, journeys: [] }, settings: { journeys: {} } };

describe('isStopped', () => {
  it('is false with no bundle, and for a journey nothing stops', () => {
    expect(isStopped(undefined, 'a')).toBe(false);
    expect(isStopped(on, 'a')).toBe(false);
    expect(isStopped(on, 'constructor')).toBe(false);
  });
  it('reads a stop of the site, a stop of the journey and the switch in settings', () => {
    expect(isStopped({ ...on, killed: { site: true, journeys: [] } }, 'a')).toBe(true);
    const one = { ...on, killed: { site: false, journeys: ['a'] } };
    expect([isStopped(one, 'a'), isStopped(one, 'b')]).toEqual([true, false]);
    const off = { ...on, settings: { journeys: { a: { enabled: false }, b: { enabled: true } } } };
    expect([isStopped(off, 'a'), isStopped(off, 'b')]).toEqual([true, false]);
  });
});

describe('exposeOf', () => {
  it("is the journey's own, unless settings replace it", () => {
    const settings: Settings = { journeys: { 'book-visit': { expose: ['webmcp'] } } };
    expect(exposeOf(journey, undefined)).toEqual(['url']);
    expect(exposeOf(journey, { journeys: { 'book-visit': {} } })).toEqual(['url']);
    expect(exposeOf(journey, settings)).toEqual(['webmcp']);
    expect(exposeOf({ ...journey, id: 'constructor' }, settings)).toEqual(['url']);
    expect(exposeOf({ ...journey, expose: undefined } as never, undefined)).toEqual([]);
  });
});

it('isSecret reads the format and writeOnly', () => {
  expect(isSecret({ type: 'string', format: 'password' })).toBe(true);
  expect(isSecret({ type: 'string', writeOnly: true })).toBe(true);
  expect(isSecret({ type: 'string', format: 'email' })).toBe(false);
});

describe('isLoopback', () => {
  it.each(['localhost', 'LOCALHOST:5173', 'shop.localhost', '127.0.0.1:80', '::1', '[::1]:3000'])(
    'counts %s as this machine',
    (host) => {
      expect(isLoopback(host)).toBe(true);
      if (host !== '::1') expect(originOf(host)).toBe(`http://${host}`);
    },
  );
  it.each(['', 'notlocalhost', '127.0.0.1.nip.io', '127.0.0.999', '127.0.1', '[::2]', '0.0.0.0'])(
    'does not count "%s"',
    (host) => {
      expect(isLoopback(host)).toBe(false);
      expect(originOf(host)).toBe(`https://${host}`);
    },
  );
});

it('markersOf lists the markers of steps, branches, approvals and the goal', () => {
  expect(markersOf(journey)).toEqual([
    { key: 'day', step: 'day' },
    { key: 'slots', step: 'branch-slots' },
    { key: 'waitlist', step: 'branch-slots' },
    { key: 'slot', step: 'slot' },
    { key: 'join', step: 'join' },
    { key: 'send', step: 'send' },
    { key: 'approved-note', step: 'send' },
    { key: 'visit-form' },
    { key: 'booked' },
  ]);
});
