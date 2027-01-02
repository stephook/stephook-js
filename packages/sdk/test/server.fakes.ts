import type { ServerBundle } from '@stephook/protocol';
import { expect, vi } from 'vitest';
import { createBundleKeys, signBundle } from '../src/bundle/sign';
import { verifyBundle } from '../src/bundle/verify';
import { createServer } from '../src/server/create';

export const site = 'us1_abcdefghij0123456789';
export const serverKey = `shk_${site}_${'k'.repeat(43)}`;
export const HOUR = 3_600_000;

export const words = (version: number, description: string, rest: Partial<ServerBundle> = {}) => ({
  for: 'server' as const,
  site,
  environment: 'production',
  version,
  configHash: String(version).repeat(64),
  publishedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + HOUR).toISOString(),
  tools: [{ name: 'track_order', description }],
  ...rest,
});

/** StepHook as a server sees it: each request it got, and what it answers next. */
export async function fakeStephook() {
  const { publicKeys, signingKeys } = await createBundleKeys('test');
  const requests: {
    url: string;
    headers: Record<string, string>;
    body: Record<string, unknown>;
  }[] = [];
  let sync: () => Response | Promise<Response> = () => new Response(null, { status: 204 });
  let events: () => Response = () => new Response(null, { status: 204 });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('manual');
    requests.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string),
    });
    return Promise.resolve(url.endsWith('/server/sync') ? sync() : events());
  });
  return {
    requests,
    syncs: () => requests.filter(({ url }) => url.endsWith('/server/sync')),
    sent: () =>
      requests.filter(({ url }) => url.endsWith('/events')).flatMap(({ body }) => body.events),
    serve: async (bundle: unknown, keys = signingKeys) => {
      const file = await signBundle(JSON.stringify(bundle), keys);
      sync = () => Response.json(file);
    },
    answerSync: (answer: typeof sync) => (sync = answer),
    answerEvents: (answer: typeof events) => (events = answer),
    server: () => createServer({ verify: (file) => verifyBundle(file, publicKeys) }),
  };
}
