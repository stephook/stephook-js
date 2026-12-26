// @vitest-environment jsdom
/** What a page reads that somebody else wrote: the address it is opened with, and a signed file. */
import type { ArgsSchema } from '@stephook/protocol';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url } from '../src/bundle/base64url';
import type { BundlePublicKey } from '../src/bundle/keys';
import { createBundleKeys, signBundle, type BundleSigningKey } from '../src/bundle/sign';
import { verifyBundle } from '../src/bundle/verify';
import { readLink } from '../src/link/read';
import { sortArgs } from '../src/perform/args';

const name = fc.oneof(
  fc.string({ minLength: 1 }),
  fc.constantFrom('journey', 'via', 'date', 'pin', '__proto__', 'constructor', 'toString'),
);
/** In a query a space, `&`, `=`, `#`, `?` and `%` are written as codes. */
const written = (text: string) => encodeURIComponent(text);
/** Lone halves of a character can't be written in an address. */
const text = fc.string({ unit: 'grapheme' });

describe('any address', () => {
  it('is read without an exception', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary' }), fc.boolean(), (random, ours) => {
        history.replaceState(null, '', '/book');
        location.hash = ours ? `sh.journey=x&sh.${random}` : random;
        const link = readLink();
        if (ours) expect(location.hash).not.toMatch(/^#sh\.journey/);
        else if (!location.hash.includes('sh.')) expect(link).toBeUndefined();
      }),
      { numRuns: 300 },
    );
  });

  it('gives back every value that was written in it, and leaves none in the address', async () => {
    await fc.assert(
      fc.property(fc.dictionary(fc.stringMatching(/^[a-z]{3,9}$/), text), (values) => {
        const args = { ...values };
        // The names a link uses for itself, which no argument can have.
        delete args.journey;
        delete args.via;
        const pairs = Object.entries(args).map(([key, value]) => `sh.${key}=${written(value)}`);
        history.replaceState(null, '', `/book#${['sh.journey=quote', ...pairs].join('&')}`);
        expect(readLink()).toEqual({ journey: 'quote', via: undefined, args });
        expect(location.href).not.toContain('sh.');
      }),
      { numRuns: 300 },
    );
  });
});

describe("any link's arguments", () => {
  const schema: ArgsSchema = {
    type: 'object',
    properties: {
      date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      guests: { type: 'integer', minimum: 1, maximum: 8 },
      pin: { type: 'string', format: 'password' },
      phone: { type: 'string' },
    },
    required: ['date'],
    additionalProperties: false,
  };

  it('never fill in a secret, what the site fills in, or a name the journey does not have', async () => {
    const input = fc.dictionary(fc.oneof(name, fc.constantFrom('guests', 'phone')), fc.string());
    await fc.assert(
      fc.property(input, (given) => {
        const { args, left } = sortArgs(
          given,
          schema,
          () => false,
          (step) => step === 'phone',
        );
        for (const key of Object.keys(args)) expect(['date', 'guests']).toContain(key);
        const { invalid, sensitive, unknown } = left;
        const sorted = Object.keys(args).length + invalid.length + sensitive.length + unknown;
        expect(sorted).toBe(Object.keys(given).length);
      }),
      { numRuns: 500 },
    );
  });
});

describe('any signed file', () => {
  let publicKeys: BundlePublicKey[];
  let signingKeys: BundleSigningKey[];
  beforeAll(async () => {
    ({ publicKeys, signingKeys } = await createBundleKeys('fuzz'));
  });

  it('is read back as it was signed', async () => {
    await fc.assert(
      fc.asyncProperty(text, async (payload) => {
        const file = await signBundle(payload, signingKeys);
        expect(await verifyBundle(file, publicKeys)).toEqual({ payload });
      }),
      { numRuns: 50 },
    );
  });

  it('is rejected when one byte of what was signed, or of a signature, is another', async () => {
    const file = await signBundle('{"site":"us_1","killed":false}', signingKeys);
    const change = (encoded: string, where: number, by: number) => {
      const bytes = fromBase64Url(encoded);
      bytes[where % bytes.length]! ^= by;
      return toBase64Url(bytes);
    };
    const part = fc.constantFrom('payload', 0, 1);
    await fc.assert(
      fc.asyncProperty(part, fc.nat(), fc.integer({ min: 1, max: 255 }), async (of, at, by) => {
        const changed = structuredClone(file);
        if (of === 'payload') changed.payload = change(file.payload, at, by);
        else changed.signatures[Number(of)]!.sig = change(file.signatures[Number(of)]!.sig, at, by);
        expect(await verifyBundle(changed, publicKeys)).toEqual({ rejected: 'bad_signature' });
      }),
      { numRuns: 200 },
    );
  });

  it('is rejected when it is anything else', async () => {
    const signature = fc.record({
      alg: fc.constantFrom('ES256', 'ML-DSA-65', 'none', '__proto__'),
      kid: fc.constantFrom('fuzz', 'other'),
      sig: fc.oneof(fc.base64String(), fc.string()),
    });
    const file = fc.record({ payload: fc.string(), signatures: fc.array(signature) });
    await fc.assert(
      fc.asyncProperty(fc.oneof(file, fc.anything()), async (value) => {
        expect(await verifyBundle(value, publicKeys)).toHaveProperty('rejected');
      }),
      { numRuns: 300 },
    );
  });
});
