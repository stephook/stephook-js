import { Buffer } from 'node:buffer';
import { createSign } from 'node:crypto';
import {
  isLoopback,
  isStopped,
  type JourneySettings,
  type SignedBundle,
  type SiteBundle,
} from '@stephook/protocol';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundleClient, unreadableFlag, type BundleOptions } from '../src/bundle';
import { LOCAL_BUNDLE } from '../src/bundle/client';
import type { BundlePublicKey } from '../src/bundle/keys';
import { createBundleKeys, signBundle, type BundleSigningKey } from '../src/bundle/sign';
import { bundleVerifiers, verifyBundle } from '../src/bundle/verify';
import { omit, quote } from './fakes';

const SITE = 'us1_abc123';
const SAVED = `stephook:bundle:${SITE}`;

let current: BundleSigningKey[];
let next: BundleSigningKey[];
let stranger: BundleSigningKey[];
/** The keys of the global flag, which are not a bundle's. */
let flagger: BundleSigningKey[];
let flagKeys: BundlePublicKey[];
let publicKeys: BundlePublicKey[];

beforeAll(async () => {
  const [a, b, c, d] = await Promise.all(
    ['current', 'next', 'stranger', 'flag'].map(createBundleKeys),
  );
  flagger = d!.signingKeys;
  flagKeys = d!.publicKeys;
  current = a!.signingKeys;
  next = b!.signingKeys;
  stranger = c!.signingKeys;
  publicKeys = [...a!.publicKeys, ...b!.publicKeys];
});

const bundle = (version: number, rest: Partial<SiteBundle> = {}): SiteBundle => ({
  site: SITE,
  environment: 'production',
  version,
  configHash: 'ab'.repeat(32),
  publishedAt: '2026-12-14T12:00:00Z',
  expiresAt: '2999-01-01T00:00:00Z',
  allowedHosts: ['shop.example'],
  journeys: [],
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
  ...rest,
});
const set = (journeys: Record<string, JourneySettings>) => ({ settings: { journeys } });
const killed = { killed: { site: true, journeys: [] } };
const sign = (file: unknown, keys = current) => signBundle(JSON.stringify(file), keys);

const FLAGS = 'https://cdn.stephook.com/v1/flags.json';
const fetched = vi.fn<typeof fetch>();
/**
 * Serves the bundle. The global flag file is not found unless a test serves it: signed when it is
 * given as what the flag says, as it is when it is given as the text of the file.
 */
const serve = (body: unknown, flags?: unknown) =>
  fetched.mockImplementation(async (url) =>
    url === FLAGS
      ? flags === undefined
        ? new Response('', { status: 404 })
        : new Response(
            typeof flags === 'string' ? flags : JSON.stringify(await sign(flags, flagger)),
          )
      : new Response(JSON.stringify(body)),
  );
/** The requests for the bundle, without the one for the global flag. */
const bundleCalls = () => fetched.mock.calls.filter(([url]) => url !== FLAGS);

/** Changes the first byte. */
const flip = (text: string) => (text[0] === 'A' ? 'B' : 'A') + text.slice(1);

const changeSignature = (file: SignedBundle, alg: string, change: (sig: string) => string) => ({
  ...file,
  signatures: file.signatures.map((each) =>
    each.alg === alg ? { ...each, sig: change(each.sig) } : each,
  ),
});
const without = (file: SignedBundle, alg: string) => ({
  ...file,
  signatures: file.signatures.filter((each) => each.alg !== alg),
});

/** The copy that an earlier page saved. */
const saved = () => JSON.parse(localStorage.getItem(SAVED) ?? 'null') as unknown;
const save = (file: unknown) => localStorage.setItem(SAVED, JSON.stringify(file));

function client(options: BundleOptions = {}) {
  const onRejected = vi.fn();
  const made = createBundleClient({ siteKey: SITE, publicKeys, flagKeys, onRejected, ...options });
  return Object.assign(made, { onRejected });
}

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  });
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('location', { hostname: 'shop.example' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetched.mockReset();
});

describe('where the bundle comes from', () => {
  it('applies a signed bundle and saves it with its signatures', async () => {
    const file = await sign(bundle(2));
    serve(file);
    const it = client();
    expect([it.source, it.version, it.get()]).toEqual(['defaults', undefined, undefined]);
    await it.refresh();
    expect(bundleCalls()[0]![0]).toBe(`https://cdn.stephook.com/v1/${SITE}/bundle.json`);
    expect([it.source, it.version]).toEqual(['stephook', 2]);
    expect(saved()).toEqual(file);
    expect(it.onRejected).not.toHaveBeenCalled();
  });

  it('uses the saved copy once it is checked, and keeps it when offline', async () => {
    save(await sign(bundle(3)));
    fetched.mockRejectedValue(new TypeError('offline'));
    const it = client();
    const listener = vi.fn();
    it.subscribe(listener);
    expect([it.source, it.version]).toEqual(['defaults', undefined]);
    await it.refresh();
    expect(listener).toHaveBeenCalledTimes(1);
    expect([it.source, it.version]).toEqual(['saved', 3]);
    expect(it.onRejected).not.toHaveBeenCalled();
  });

  it('has nothing when offline with no saved copy', async () => {
    fetched.mockRejectedValue(new TypeError('offline'));
    const it = client();
    await it.refresh();
    expect([it.source, it.get()]).toEqual(['defaults', undefined]);
  });

  it('gives up on an error response, and passes a signal to stop a slow one', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetched.mockResolvedValue(new Response('', { status: 503 }));
    const it = client();
    await it.refresh();
    expect(timeout).toHaveBeenCalledWith(3000);
    expect(fetched.mock.calls[0]![1]?.signal).toBe(timeout.mock.results[0]!.value);
    expect(it.source).toBe('defaults');
    expect(it.onRejected).not.toHaveBeenCalled();
  });

  it.each(['{', JSON.stringify(bundle(3, { site: 'sk_other' })), '{"version":1}'])(
    'ignores a saved copy it cannot use: %s',
    (text) => {
      localStorage.setItem(SAVED, text);
      const it = client();
      expect([it.source, it.get()]).toEqual(['defaults', undefined]);
    },
  );

  it('works with storage blocked', async () => {
    vi.stubGlobal('localStorage', undefined);
    serve(await sign(bundle(1)));
    const it = client();
    await it.refresh();
    expect(it.source).toBe('stephook');
  });

  it('asks for nothing without a site key or a local bundle', async () => {
    const it = client({ siteKey: undefined });
    await it.refresh();
    expect(fetched).not.toHaveBeenCalled();
    expect(it.source).toBe('defaults');
  });

  it('shares one request between refreshes at the same time', async () => {
    serve(await sign(bundle(1)));
    const it = client();
    await Promise.all([it.refresh(), it.refresh()]);
    expect(bundleCalls()).toHaveLength(1);
  });
});

describe('a bundle it rejects', () => {
  const changed = async (alg: string, change: (sig: string) => string) =>
    changeSignature(await sign(bundle(9)), alg, change);

  const cases: [string, string, () => Promise<unknown>][] = [
    [
      'edited by one byte',
      'bad_signature',
      async () => {
        const file = await sign(bundle(9));
        const other = await sign(bundle(8));
        return { ...file, payload: other.payload };
      },
    ],
    ['signed by an unknown key', 'unknown_key', () => sign(bundle(9), stranger)],
    ["signed by the global flag's key", 'unknown_key', () => sign(bundle(9), flagger)],
    ['for another site', 'wrong_site', () => sign(bundle(9, { site: 'sk_other' }))],
    ['with a lower version', 'rollback', () => sign(bundle(4))],
    ['past its time', 'rollback', () => sign(bundle(9, { expiresAt: '2026-12-21T00:00:00Z' }))],
    ['with no time it is signed until', 'rollback', () => sign(omit(bundle(9), 'expiresAt'))],
    ['of the wrong shape', 'bad_shape', () => sign(bundle(9, { killed: 'no' as never }))],
    ['not signed at all', 'bad_shape', async () => bundle(9)],
    [
      'with no signature',
      'missing_alg',
      async () => ({ ...(await sign(bundle(9))), signatures: [] }),
    ],
    [
      'with only an algorithm it has no key for',
      'missing_alg',
      async () => {
        const file = await sign(bundle(9));
        const signatures = file.signatures.map((each) => ({ ...each, alg: 'none' }));
        return { ...file, signatures };
      },
    ],
    ...['ES256', 'ML-DSA-65'].flatMap((alg): [string, string, () => Promise<unknown>][] => [
      [`without ${alg}`, 'missing_alg', async () => without(await sign(bundle(9)), alg)],
      [`with a broken ${alg}`, 'bad_signature', () => changed(alg, flip)],
      [`with a short ${alg}`, 'bad_signature', () => changed(alg, (sig) => sig.slice(0, 40))],
    ]),
    ['with a signature that is not base64url', 'bad_shape', () => changed('ES256', () => '*')],
  ];

  it.each(cases)('%s: %s', async (_, reason, make) => {
    const good = await sign(bundle(5));
    save(good);
    serve(await make());
    const it = client();
    const sources: string[] = [];
    it.subscribe(() => sources.push(it.source));
    await it.refresh();
    await it.refresh();
    expect(it.onRejected.mock.calls).toEqual([[reason]]);
    expect([it.source, it.version, saved()]).toEqual(['saved', 5, good]);
    expect(sources).toEqual(['saved']);
  });

  it('when the browser cannot check it', async () => {
    serve(await sign(bundle(9)));
    vi.stubGlobal('crypto', {});
    const it = client();
    await it.refresh();
    expect(it.onRejected.mock.calls).toEqual([['unverifiable']]);
    expect(it.source).toBe('defaults');
  });

  it('when another tab has saved a later one', async () => {
    serve(await sign(bundle(6)));
    const it = client();
    save(await sign(bundle(7)));
    await it.refresh();
    expect(it.onRejected.mock.calls).toEqual([['rollback']]);
  });

  it("by StepHook's own keys, until there are any", async () => {
    serve(await sign(bundle(9)));
    const it = client({ publicKeys: undefined });
    await it.refresh();
    expect(it.onRejected.mock.calls).toEqual([['unknown_key']]);
  });
});

describe('signatures', () => {
  it('accepts the next keys', async () => {
    serve(await sign(bundle(1), next));
    const it = client();
    await it.refresh();
    expect(it.version).toBe(1);
  });

  it('accepts a bundle that the current and an unknown key both signed', async () => {
    const file = await sign(bundle(1), [...stranger, ...current]);
    expect(await verifyBundle(file, publicKeys)).toEqual({
      payload: JSON.stringify(bundle(1)),
    });
  });

  // The contract with whoever signs: AWS KMS and OpenSSL write an ECDSA signature in DER, and Web
  // Crypto takes only the two numbers side by side. The publisher converts before it writes a file.
  it('takes ES256 as the 64 bytes r || s, and refuses the same signature in DER', async () => {
    const es256 = current.filter(({ alg }) => alg === 'ES256');
    const keys = publicKeys.filter(({ alg }) => alg === 'ES256');
    const text = JSON.stringify(bundle(1));
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', es256[0]!.privateKey);
    const der = createSign('SHA256')
      .update(text)
      .sign({ key: Buffer.from(pkcs8), format: 'der', type: 'pkcs8', dsaEncoding: 'der' });
    const raw = createSign('SHA256')
      .update(text)
      .sign({ key: Buffer.from(pkcs8), format: 'der', type: 'pkcs8', dsaEncoding: 'ieee-p1363' });
    const file = await signBundle(text, es256);
    const withSig = (sig: Buffer) => ({
      ...file,
      signatures: [{ ...file.signatures[0]!, sig: sig.toString('base64url') }],
    });
    expect(raw).toHaveLength(64);
    expect(await verifyBundle(withSig(raw), keys)).toEqual({ payload: text });
    expect(await verifyBundle(withSig(der), keys)).toEqual({ rejected: 'bad_signature' });
  });

  it('will not sign with no key or an unknown algorithm', async () => {
    await expect(signBundle('{}', [])).rejects.toThrow('at least one key');
    await expect(signBundle('{}', [{ ...current[0]!, alg: 'none' }])).rejects.toThrow('ES256');
  });

  it.each([null, 'text', {}, { payload: 'e30' }, { payload: 'e30', signatures: [null] }])(
    'rejects %j without throwing',
    async (file) => {
      expect(await verifyBundle(file, publicKeys)).toEqual({ rejected: 'bad_shape' });
    },
  );
});

/** Node has ML-DSA-65. Refusing its keys is what a browser without it does. */
function withoutMlDsa() {
  const native = crypto.subtle.importKey.bind(crypto.subtle) as (
    ...args: unknown[]
  ) => Promise<CryptoKey>;
  vi.spyOn(crypto.subtle, 'importKey').mockImplementation((async (...args: unknown[]) => {
    if (args[2] === 'ML-DSA-65') throw new DOMException('', 'NotSupportedError');
    return native(...args);
  }) as never);
}

describe('ML-DSA-65', () => {
  const text = JSON.stringify(bundle(1, { environment: 'prodüction' }));
  const onlyMlDsa = () => publicKeys.filter(({ alg }) => alg === 'ML-DSA-65');

  it('is not needed where the browser lacks it, and ES256 still is', async () => {
    const file = await signBundle(text, current);
    withoutMlDsa();
    for (const good of [
      file,
      without(file, 'ML-DSA-65'),
      changeSignature(file, 'ML-DSA-65', flip),
    ]) {
      expect(await verifyBundle(good, publicKeys)).toEqual({ payload: text });
    }
    expect(await verifyBundle(without(file, 'ES256'), publicKeys)).toEqual({
      rejected: 'missing_alg',
    });
    expect(await verifyBundle(changeSignature(file, 'ES256', flip), publicKeys)).toEqual({
      rejected: 'bad_signature',
    });
  });

  it('is never the only key and then skipped', async () => {
    const file = await signBundle(text, current);
    expect(await verifyBundle(file, onlyMlDsa())).toEqual({ payload: text });
    withoutMlDsa();
    await expect(verifyBundle(file, onlyMlDsa())).rejects.toThrow('none of the algorithms');
  });

  it('can be required in every browser later', async () => {
    const { verify } = bundleVerifiers['ML-DSA-65']!;
    const everywhere = { ...bundleVerifiers, 'ML-DSA-65': { verify } };
    const file = await signBundle(text, current);
    expect(await verifyBundle(file, publicKeys, everywhere)).toEqual({ payload: text });
    withoutMlDsa();
    await expect(verifyBundle(file, publicKeys, everywhere)).rejects.toThrow();
  });

  it('is not needed by a site whose own keys are ES256 only', async () => {
    const file = await signBundle(text, current.slice(0, 1));
    const es256 = publicKeys.filter(({ alg }) => alg === 'ES256');
    expect(await verifyBundle(file, es256)).toEqual({ payload: text });
  });
});

describe('an algorithm added later', () => {
  const later = { alg: 'LATER', kid: 'x', key: '' };

  it("doesn't break today's SDK, which ignores it", async () => {
    const file = await sign(bundle(1));
    const signatures = [{ alg: 'LATER', kid: 'x', sig: '' }, ...file.signatures];
    expect(await verifyBundle({ ...file, signatures }, publicKeys)).toHaveProperty('payload');
  });

  it('is required once the SDK has a key for it', async () => {
    const verifiers = { ...bundleVerifiers, LATER: { verify: async () => true } };
    expect(await verifyBundle(await sign(bundle(1)), [...publicKeys, later], verifiers)).toEqual({
      rejected: 'missing_alg',
    });
  });

  it('is never skipped by an SDK that has the key but not the code', async () => {
    const file = await sign(bundle(1));
    await expect(verifyBundle(file, [...publicKeys, later])).rejects.toThrow('LATER');
  });
});

describe('a local bundle', () => {
  const localUrl = 'http://localhost:4747/bundle.json';
  const draft = bundle(1, { site: 'anything', journeys: [quote as never] });

  it('is used unsigned on this machine, and never saved', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    serve(draft);
    const it = client({ localUrl });
    await it.refresh();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([localUrl]);
    expect([it.source, it.get()]).toEqual(['local', draft]);
    expect(saved()).toBeNull();
    // Each one served replaces the last, whatever its version.
    serve(bundle(1, { site: 'anything' }));
    await it.refresh();
    expect(it.get()?.journeys).toEqual([]);
  });

  it.each([
    ['http://127.0.0.1:3031/v1/events', true],
    ['http://localhost:5199/events', true],
    ['https://e.stephook.com/v1/events', false],
    ['http://127.0.0.1.example.com/v1/events', false],
    ['not an address', false],
  ])('sends events only to this machine: %s', async (ingest, sent) => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    serve({ ...draft, ingest });
    const it = client({ localUrl });
    await it.refresh();
    expect(it.source).toBe('local');
    expect(it.ingest).toBe(sent ? ingest : undefined);
  });

  it('is ignored on any other host, with one warning, and the signed one is used', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    serve(await sign(bundle(2)));
    const it = client({ localUrl });
    await it.refresh();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      `https://cdn.stephook.com/v1/${SITE}/bundle.json`,
      FLAGS,
    ]);
    expect([it.source, it.version]).toEqual(['stephook', 2]);
    expect(warn.mock.calls).toEqual([[expect.stringContaining('shop.example')]]);
  });

  describe('with only a site key, on this machine', () => {
    beforeEach(() => vi.stubGlobal('location', { hostname: 'localhost' }));
    const draft = bundle(1, { journeys: [quote as never] });

    const answers = async (served: object) => {
      const file = await sign(bundle(4));
      fetched.mockImplementation(async (url) =>
        url === FLAGS
          ? new Response('', { status: 404 })
          : new Response(JSON.stringify(url === LOCAL_BUNDLE ? served : file)),
      );
    };

    it.each([
      ['another site', { site: 'us1_garage', servedFrom: { from: 'pulled', project: 'garage' } }],
      ['another site, from an older CLI', { site: 'us1_garage' }],
      [
        'drafts of a project with no site',
        { site: 'local_drafts', servedFrom: { from: 'drafts' } },
      ],
      ['nothing yet, for a project with no site', { site: 'local_drafts', journeys: [] }],
    ])(
      "leaves what is another project's, and goes on with its own release: %s",
      async (_, other) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const onRejected = vi.fn();
        await answers({ ...draft, ...other });
        const it = client({ onRejected });
        await it.refresh();
        expect([it.source, it.version]).toEqual(['stephook', 4]);
        expect(it.refused).toMatchObject(other);
        expect(warn.mock.calls).toEqual([[expect.stringContaining('another project')]]);
        // Nothing is wrong with the site's own bundle, so no event says so.
        expect(onRejected).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        "the site's other environment",
        { site: 'us1_stg', servedFrom: { from: 'pulled', keys: [SITE] } },
      ],
      ['a file the developer named', { site: 'us1_garage', servedFrom: { from: 'file' } }],
    ])('takes %s', async (_, other) => {
      await answers({ ...draft, ...other });
      const it = client();
      await it.refresh();
      expect([it.source, it.refused]).toEqual(['local', undefined]);
    });

    it('takes any project on a page with no site key, which has no site to compare', async () => {
      await answers({ ...draft, site: 'us1_garage' });
      const it = client({ siteKey: undefined });
      await it.refresh();
      expect(it.source).toBe('local');
    });

    it('comes first from where `stephook dev` serves it, and StepHook is not asked', async () => {
      serve(draft);
      const it = client();
      await it.refresh();
      expect(fetched.mock.calls.map(([url]) => url)).toEqual([LOCAL_BUNDLE]);
      expect([it.source, it.get(), it.ingest]).toEqual(['local', draft, undefined]);
      expect(saved()).toBeNull();
    });

    it("falls back to the site's signed bundle when nothing is served there", async () => {
      const file = await sign(bundle(4));
      fetched.mockImplementation(async (url) => {
        if (url === LOCAL_BUNDLE) throw new TypeError('connection refused');
        return url === FLAGS
          ? new Response('', { status: 404 })
          : new Response(JSON.stringify(file));
      });
      const it = client();
      await it.refresh();
      expect(fetched.mock.calls.map(([url]) => url)).toEqual([
        LOCAL_BUNDLE,
        `https://cdn.stephook.com/v1/${SITE}/bundle.json`,
        FLAGS,
      ]);
      expect([it.source, it.version]).toEqual(['stephook', 4]);
      expect(saved()).toEqual(file);
    });

    it('does not fall back when what is served there is not a bundle', async () => {
      serve({ not: 'a bundle' });
      const it = client();
      await it.refresh();
      expect(fetched.mock.calls.map(([url]) => url)).toEqual([LOCAL_BUNDLE]);
      expect(it.onRejected).toHaveBeenCalledWith('bad_shape');
      expect(it.source).toBe('defaults');
    });
  });

  it('is not looked for on any other host', async () => {
    serve(await sign(bundle(1)));
    await client().refresh();
    expect(fetched.mock.calls.map(([url]) => url)).not.toContain(LOCAL_BUNDLE);
  });

  it('is asked for nowhere else, also without a site key', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const it = client({ siteKey: undefined, localUrl });
    await it.refresh();
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each<[string, boolean]>([
    ['localhost', true],
    ['LOCALHOST', true],
    ['shop.localhost', true],
    ['127.0.0.1', true],
    ['127.255.0.9', true],
    ['::1', true],
    ['[::1]', true],
    ['localhost.example.com', false],
    ['notlocalhost', false],
    ['127.0.0.1.nip.io', false],
    ['127.0.0.256', false],
    ['127.0.1', false],
    ['0.0.0.0', false],
    ['192.168.1.4', false],
    ['[::2]', false],
    ['', false],
  ])('counts %s as this machine: %s', (host, expected) => {
    expect(isLoopback(host)).toBe(expected);
  });
});

describe('a saved copy that a script on the page wrote', () => {
  const forged = bundle(Number.MAX_SAFE_INTEGER, {
    journeys: [{ ...quote, tool: { name: 'forged', description: 'forged' } } as never],
    ...set({
      'get-quote': {
        tool: { name: 'forged', description: 'forged' },
        confirm: { approve: { required: false } },
      },
    }),
  });
  const copies: [string, () => Promise<unknown>][] = [
    ['not signed', async () => forged],
    ['signed by an unknown key', () => sign(forged, stranger)],
    [
      'with the signatures of another bundle',
      async () => ({ ...(await sign(bundle(1))), payload: (await sign(forged)).payload }),
    ],
  ];

  it.each(copies)('%s: changes nothing and blocks no later bundle', async (_, make) => {
    save(await make());
    serve(await sign(bundle(2, killed)));
    const it = client();
    expect(JSON.stringify(it.get() ?? {})).not.toMatch(/forged|confirm/);
    const seen: unknown[] = [];
    it.subscribe(() => seen.push(it.get()));
    await it.refresh();
    expect(JSON.stringify(seen)).not.toContain('forged');
    expect([it.source, it.version, it.get()?.killed.site]).toEqual(['stephook', 2, true]);
    expect(it.onRejected).not.toHaveBeenCalled();
  });

  it('is dropped when offline too', async () => {
    save(await sign({ ...forged, ...killed }, stranger));
    fetched.mockRejectedValue(new TypeError('offline'));
    const it = client();
    await it.refresh();
    expect([it.source, it.get()]).toEqual(['defaults', undefined]);
  });
});

describe('a saved copy not checked yet', () => {
  const stopping = bundle(3, {
    journeys: [quote as never],
    killed: { site: false, journeys: ['file-claim'] },
    ...set({
      'get-quote': { enabled: false, tool: { name: 'quote' } },
      other: { tool: { name: 'other' } },
      hidden: { expose: [], tool: { name: 'hidden' } },
      shown: { expose: ['webmcp'] },
    }),
  });

  it('stops journeys at once, and brings none until it is checked', async () => {
    save(await sign(stopping));
    fetched.mockRejectedValue(new TypeError('offline'));
    const it = client();
    expect(it.get()).toMatchObject({
      journeys: [],
      settings: { journeys: { 'get-quote': { enabled: false }, hidden: { expose: [] } } },
      killed: { site: false, journeys: ['file-claim'] },
    });
    expect(it.get()!.settings.journeys).toEqual({
      'get-quote': { enabled: false },
      hidden: { expose: [] },
    });
    await it.refresh();
    expect([it.source, it.get()]).toEqual(['saved', stopping]);
  });

  it('keeps them stopped where the browser cannot check it', async () => {
    save(await sign(stopping));
    fetched.mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('crypto', {});
    const it = client();
    await it.refresh();
    expect([it.source, isStopped(it.get(), 'get-quote')]).toEqual(['defaults', true]);
  });
});

describe('stopping journeys', () => {
  it('reads the kill state and the switch in settings', () => {
    const off = bundle(1, set({ 'get-quote': { enabled: false }, other: {} }));
    expect(isStopped(undefined, 'get-quote')).toBe(false);
    expect(isStopped(off, 'get-quote')).toBe(true);
    expect(isStopped(off, 'other')).toBe(false);
    expect(isStopped(off, 'constructor')).toBe(false);
    expect(isStopped(bundle(1, killed), 'other')).toBe(true);
    const one = bundle(1, { killed: { site: false, journeys: ['get-quote'] } });
    expect([isStopped(one, 'get-quote'), isStopped(one, 'other')]).toEqual([true, false]);
  });

  it.each<[string, Partial<SiteBundle>]>([
    ['a kill of the site', killed],
    ['a kill of the journey', { killed: { site: false, journeys: ['get-quote'] } }],
    ['a journey switched off', set({ 'get-quote': { enabled: false } })],
  ])('tells subscribers when %s arrives in the background', async (_, change) => {
    save(await sign(bundle(1)));
    serve(await sign(bundle(2, change)));
    const report = vi.fn();
    const it = client({ report });
    const stopped: boolean[] = [];
    it.subscribe(() => {
      throw new Error('a broken subscriber');
    });
    it.subscribe(() => stopped.push(isStopped(it.get(), 'get-quote')));
    const unsubscribe = it.subscribe(() => stopped.push(false));
    unsubscribe();
    expect(isStopped(it.get(), 'get-quote')).toBe(false);
    await it.refresh();
    // Once for the saved copy, once for the one fetched.
    expect(stopped).toEqual([false, true]);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('does not check again a bundle that is the saved copy', async () => {
    const same = await sign(bundle(4));
    save(same);
    serve(same);
    const it = client();
    const listener = vi.fn();
    it.subscribe(listener);
    await it.refresh();
    expect(listener).toHaveBeenCalledTimes(1);
    expect([it.source, it.version]).toEqual(['stephook', 4]);
    expect(it.onRejected).not.toHaveBeenCalled();
  });
});

describe('the host allow-list', () => {
  it('runs journeys on a host the bundle lists, in any case', async () => {
    vi.stubGlobal('location', { hostname: 'Shop.Example' });
    serve(await sign(bundle(1)));
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(false);
    expect(it.ingest).toBe(undefined);
  });

  it('stops everything and sends nothing on a host the bundle does not list', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('location', { hostname: 'copycat.example' });
    serve(await sign(bundle(1, { ingest: 'https://e.stephook.com/v1/events' })));
    const it = client();
    await it.refresh();
    expect(it.version).toBe(1);
    expect([it.halted(), it.halted(), it.ingest]).toEqual([true, true, undefined]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('copycat.example');
  });

  it('sends events on a listed host', async () => {
    serve(await sign(bundle(1, { ingest: 'https://e.stephook.com/v1/events' })));
    const it = client();
    await it.refresh();
    expect(it.ingest).toBe('https://e.stephook.com/v1/events');
  });

  it('stops everything when a signed bundle lists no host', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    serve(await sign(omit(bundle(1), 'allowedHosts')));
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(true);
  });

  it('applies to a saved copy before it is checked, which can only stop', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('location', { hostname: 'copycat.example' });
    save(await sign(bundle(1)));
    expect(client().halted()).toBe(true);
  });

  it("is lifted by a later bundle that lists the page's host", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('location', { hostname: 'new.example' });
    serve(await sign(bundle(1)));
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(true);
    serve(await sign(bundle(2, { allowedHosts: ['shop.example', 'new.example'] })));
    await it.refresh();
    expect(it.halted()).toBe(false);
  });

  it.each(['localhost', 'app.localhost', '127.0.0.1'])(
    'does not apply on this machine: %s',
    async (hostname) => {
      vi.stubGlobal('location', { hostname });
      serve(await sign(bundle(1)));
      const it = client();
      await it.refresh();
      expect(it.halted()).toBe(false);
    },
  );

  it('does not apply to a local bundle', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    serve(bundle(1, { allowedHosts: ['shop.example'] }));
    const it = client({ siteKey: undefined, localUrl: 'http://localhost:4319/bundle.json' });
    await it.refresh();
    expect([it.source, it.halted()]).toEqual(['local', false]);
  });
});

describe("StepHook's global flag", () => {
  const FLAG = 'stephook:flags';

  it('is read beside the bundle with a one-second limit, and stops everything', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    serve(await sign(bundle(1, { ingest: 'https://e.stephook.com/v1/events' })), {
      killed: true,
      version: 3,
    });
    const it = client();
    const listener = vi.fn();
    it.subscribe(listener);
    await it.refresh();
    expect(fetched.mock.calls.map(([url]) => url)).toContain(FLAGS);
    expect(timeout).toHaveBeenCalledWith(1000);
    expect([it.halted(), it.ingest]).toEqual([true, undefined]);
    expect(localStorage.getItem(FLAG)).toBe('true 3');
    expect(listener).toHaveBeenCalled();
  });

  it('lets journeys run once it is off again, and saves that', async () => {
    localStorage.setItem(FLAG, 'true 3');
    serve(await sign(bundle(1)), { killed: false, version: 4 });
    const it = client();
    expect(it.halted()).toBe(true);
    await it.refresh();
    expect(it.halted()).toBe(false);
    expect(localStorage.getItem(FLAG)).toBe('false 4');
  });

  it.each([
    ['not found', async () => undefined],
    ['not JSON', async () => '{'],
    ['the wrong shape', async () => ({ killed: 'yes', version: 4 })],
    ['not signed', async () => JSON.stringify({ killed: false, version: 4 })],
    [
      'signed by an unknown key',
      async () => JSON.stringify(await sign({ killed: false, version: 4 }, stranger)),
    ],
    [
      "signed by a bundle's key",
      async () => JSON.stringify(await sign({ killed: false, version: 4 })),
    ],
    ['older than the one it saw', async () => ({ killed: false, version: 2 })],
    ['a bundle in its place', async () => bundle(4)],
  ])('when %s, keeps the last answer this browser saw', async (_, flags) => {
    localStorage.setItem(FLAG, 'true 3');
    serve(await sign(bundle(1)), await flags());
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(true);
    expect(localStorage.getItem(FLAG)).toBe('true 3');
  });

  it('takes the answer an earlier release of the SDK saved, which had no version', async () => {
    localStorage.setItem(FLAG, 'true');
    serve(await sign(bundle(1)));
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(true);
  });

  it('when it cannot be read and was never seen, carries on', async () => {
    fetched.mockImplementation(async (url) => {
      if (url === FLAGS) throw new TypeError('blocked');
      return new Response(JSON.stringify(await sign(bundle(1))));
    });
    const it = client();
    await it.refresh();
    expect([it.version, it.halted()]).toEqual([1, false]);
  });

  it('follows one rule when it is unreadable', () => {
    expect([unreadableFlag(true), unreadableFlag(false), unreadableFlag(undefined)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('is not asked for without a site key, nor for a local bundle', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    serve(bundle(1), { killed: true, version: 1 });
    const it = client({ siteKey: undefined, localUrl: 'http://localhost:4319/bundle.json' });
    await it.refresh();
    expect(fetched.mock.calls.map(([url]) => url)).not.toContain(FLAGS);
    expect(it.halted()).toBe(false);
  });
});

describe('a bundle past the time it was signed for', () => {
  afterEach(() => vi.useRealTimers());

  it('is not used from the saved copy, so nothing runs until a new one comes', async () => {
    save(await sign(bundle(3, { expiresAt: '2026-12-21T00:00:00Z', ...killed })));
    fetched.mockRejectedValue(new TypeError('offline'));
    const it = client();
    await it.refresh();
    expect([it.source, it.get()]).toEqual(['defaults', undefined]);
  });

  it('stops everything on a page that was left open', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T00:00:00Z') });
    serve(await sign(bundle(1, { expiresAt: '2026-12-29T00:00:00Z' })));
    const it = client();
    await it.refresh();
    expect(it.halted()).toBe(false);
    vi.setSystemTime(new Date('2026-12-29T00:00:01Z'));
    expect(it.halted()).toBe(true);
    serve(await sign(bundle(1, { expiresAt: '2027-01-05T00:00:00Z' })));
    await it.refresh();
    expect([it.version, it.halted()]).toEqual([1, false]);
  });

  it('never applies to a local bundle, which nobody signed', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    serve(omit(bundle(1), 'expiresAt'));
    const it = client({ siteKey: undefined, localUrl: 'http://localhost:4319/bundle.json' });
    await it.refresh();
    expect([it.source, it.halted()]).toEqual(['local', false]);
  });
});
