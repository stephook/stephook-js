// @vitest-environment jsdom
/** What a page reads that somebody else wrote: a signed file. */
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url } from '../src/bundle/base64url';
import type { BundlePublicKey } from '../src/bundle/keys';
import { createBundleKeys, signBundle, type BundleSigningKey } from '../src/bundle/sign';
import { verifyBundle } from '../src/bundle/verify';

/** Lone halves of a character can't be written in UTF-8. */
const text = fc.string({ unit: 'grapheme' });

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
