import { describe, expect, it, vi } from 'vitest';
import { CDN, checkKeys } from './check-keys.mjs';

const signed = { payload: 'e30', signatures: [{ alg: 'ES256', kid: 'k', sig: 'AA' }] };
const serving = (files) => async (url) =>
  url in files
    ? new globalThis.Response(JSON.stringify(files[url]))
    : new globalThis.Response('', { status: 404 });
const good = async () => ({ payload: '{}' });

describe('the key check before a release', () => {
  it('lets a release go ahead while StepHook signs nothing', async () => {
    const verifyFlags = vi.fn(good);
    for (const fetch of [
      serving({}),
      serving({ [`${CDN}/flags.json`]: { killed: false } }),
      async () => {
        throw new TypeError('offline');
      },
    ]) {
      expect(await checkKeys({ fetch, verifyFlags, verifyBundle: good })).toMatchObject({
        ok: true,
      });
    }
    expect(verifyFlags).not.toHaveBeenCalled();
  });

  it('passes when the SDK can check what StepHook serves', async () => {
    const fetch = serving({
      [`${CDN}/flags.json`]: signed,
      [`${CDN}/us1_demo/bundle.json`]: signed,
    });
    const verifyBundle = vi.fn(good);
    const result = await checkKeys({ fetch, verifyFlags: good, verifyBundle, site: 'us1_demo' });
    expect(result.ok).toBe(true);
    expect(verifyBundle).toHaveBeenCalledWith(signed);
  });

  it.each(['unknown_key', 'bad_signature', 'missing_alg'])(
    'stops a release whose SDK rejects the signed flag as %s',
    async (rejected) => {
      const fetch = serving({ [`${CDN}/flags.json`]: signed });
      const result = await checkKeys({
        fetch,
        verifyFlags: async () => ({ rejected }),
        verifyBundle: good,
      });
      expect(result.ok).toBe(false);
      expect(result.lines.join()).toContain(rejected);
    },
  );

  it("stops a release whose SDK can't check the bundle of StepHook's own site", async () => {
    const fetch = serving({
      [`${CDN}/flags.json`]: signed,
      [`${CDN}/us1_demo/bundle.json`]: signed,
    });
    const verifyBundle = async () => {
      throw new Error("This version of the SDK can't check LATER signatures.");
    };
    const result = await checkKeys({ fetch, verifyFlags: good, verifyBundle, site: 'us1_demo' });
    expect(result.ok).toBe(false);
    expect(result.lines.join()).toContain('LATER');
  });
});
