/** One call to a service: each way of signing it and of sending its values, as `fetch` is given it. */
import type { ApiTool } from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, send, type Sent } from '../src/api/call';
import type { Api, ApiCallAccess } from '../src/api/options';

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);
const fetched = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('location', { href: 'https://shop.example/cart' });
  fetched.mockReset().mockImplementation(async () => json({ ok: 1 }));
});
afterEach(() => vi.unstubAllGlobals());

const place: ApiTool = {
  name: 'place_order',
  description: 'Order',
  intent: 'create.order',
  api: 'shop',
  call: 'POST /orders',
  values: [],
};
const values: Sent[] = [
  { to: 'body.item.sku', label: 'Item', value: 'JK-1' },
  { to: 'body.lines[0].n', label: 'Number', value: 2 },
  { to: 'query.v', label: 'Version', value: 3 },
];

/** Sends the tool's call through a service set up like this. */
function through(
  api: Partial<Api>,
  tool: Partial<ApiTool> = {},
  sent = values,
  access: ApiCallAccess = 'signed-in',
) {
  const whole = { ...place, ...tool };
  const shop = { url: 'https://api.shop.example/v2/', calls: { [whole.call]: access }, ...api };
  return send(whole, allowed({ shop }, whole)!, sent);
}

const last = () => {
  const [url, init] = fetched.mock.lastCall!;
  return { url, ...init } as { url: string } & RequestInit & { headers: Record<string, string> };
};

describe('the body', () => {
  it('is JSON with each value at its place', async () => {
    await through({});
    expect(last()).toMatchObject({
      url: 'https://api.shop.example/v2/orders?v=3',
      method: 'POST',
      body: '{"item":{"sku":"JK-1"},"lines":[{"n":2}]}',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
    });
  });

  it('is a form, or a form in parts', async () => {
    await through({}, { body: 'form' });
    expect(String(last().body)).toBe('item%5Bsku%5D=JK-1&lines%5B0%5D%5Bn%5D=2');
    await through(
      { headers: () => ({ 'Content-Type': 'application/json', 'X-A': '1' }) },
      { body: 'parts' },
    );
    expect([...(last().body as FormData)]).toEqual([
      ['item[sku]', 'JK-1'],
      ['lines[0][n]', '2'],
    ]);
    // The browser has to write the type itself.
    expect(last().headers).toEqual({ 'x-a': '1' });
  });

  it('is left out with nothing to put in it', async () => {
    await through({}, {}, []);
    expect(last()).not.toHaveProperty('body');
    expect(last().headers).toEqual({});
  });

  it('can’t reach the page’s own objects through a name', async () => {
    await through({}, {}, [{ to: 'body.__proto__.admin', label: 'x', value: true }]);
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });
});

describe('the sign-in', () => {
  it('can be a signature over the request', async () => {
    const headers = vi.fn(
      async ({ url, method, body }: { url: string; method: string; body?: unknown }) => ({
        'X-Signature': `${method} ${url} ${String(body).length}`,
      }),
    );
    await through({ headers });
    expect(last().headers['x-signature']).toBe('POST https://api.shop.example/v2/orders?v=3 41');
  });

  it('can be a cookie on another origin', async () => {
    await through({ credentials: 'include' });
    expect(last().credentials).toBe('include');
  });

  it('sends nothing when the site has nobody to sign for', async () => {
    expect(await through({ headers: () => null })).toMatchObject({
      status: 'not_run',
      kind: 'signed_out',
    });
    expect(fetched).not.toHaveBeenCalled();
    await expect(
      through({
        headers: () => {
          throw new Error('expired');
        },
      }),
    ).rejects.toThrow('expired');
    expect(fetched).not.toHaveBeenCalled();
    expect(await through({ headers: () => null }, {}, values, 'anyone')).toMatchObject({
      status: 'completed',
    });
  });

  it('can be the site’s own client, which may throw what the service refused', async () => {
    const own = vi.fn<NonNullable<Api['fetch']>>();
    own.mockResolvedValueOnce({ status: 201, data: { id: 5, card: '4242' } });
    expect(await through({ fetch: own }, { returns: [{ at: 'id' }] })).toMatchObject({
      status: 'completed',
      results: { id: 5 },
    });
    own.mockRejectedValueOnce({ response: { status: 403, data: 'No.' } });
    expect(await through({ fetch: own })).toMatchObject({ status: 'failed', kind: 'refused' });
    own.mockRejectedValueOnce(new Error('offline'));
    expect(await through({ fetch: own })).toMatchObject({ status: 'may_have_happened' });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('the answer', () => {
  const read = (body: unknown, ...at: string[]) => {
    fetched.mockResolvedValue(json(body));
    return through({}, { call: 'GET /x', returns: at.map((each) => ({ at: each })) }, []);
  };

  it('never gives a whole object, or anything that was not chosen', async () => {
    expect((await read({ user: { id: 1, card: '4242' } }, 'user')).results).toEqual({});
    expect((await read([[{ a: 1, b: 2 }]], '[][].a')).results).toEqual({ items: [[{ a: 1 }]] });
    expect((await read({ tags: ['x', { y: 1 }, 'z'] }, 'tags[]')).results).toEqual({
      tags: ['x', null, 'z'],
    });
  });

  it('cuts long text and lists in lists', async () => {
    const { results } = await read({ a: 'x'.repeat(5000) }, 'a');
    expect((results!.a as string).length).toBe(1001);
    const row = { b: Array.from({ length: 40 }, () => 1) };
    const nested = await read({ a: Array.from({ length: 40 }, () => row), c: 1 }, 'a[].b[]', 'c');
    expect(nested.isCut).toBe(true);
    expect(JSON.stringify(nested.results).length).toBeLessThan(2000);
  });
});

describe('what a page allows', () => {
  const calls = (access: unknown) =>
    allowed({ shop: { url: '/', calls: { 'POST /orders': access as never } } }, place);

  it('is for a user unless it says anyone, and is asked for unless it only reads', () => {
    expect(calls('anyone')).toMatchObject({ isForAnyone: true, changes: true });
    expect(calls('anyone ')).toMatchObject({ isForAnyone: false });
    expect(calls({ who: 'signed-in', reads: true })).toMatchObject({ changes: false });
    expect(calls(undefined)).toBeUndefined();
    expect(allowed({}, { ...place, api: 'constructor' })).toBeUndefined();
  });
});
