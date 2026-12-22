/** `brief()` on Node, case by case, and the same cases as a script on each runtime installed. */
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { renderBrief, type SiteBundle } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import { createBundleKeys, signBundle } from '../src/bundle/sign';
import { brief, clearBriefs } from '../src/server';
import { cases, run } from './server-brief.cases.mjs';

const site: SiteBundle = {
  site: 'use1_abc',
  environment: 'production',
  version: 3,
  configHash: 'ab'.repeat(32),
  publishedAt: '2026-12-14T12:00:00Z',
  expiresAt: '2999-01-01T00:00:00Z',
  allowedHosts: ['salon.example'],
  journeys: [
    {
      id: 'book',
      intent: 'create.appointment',
      title: 'Book a new appointment',
      tool: { name: 'book_appointment', description: 'Book an appointment' },
      expose: ['url'],
      start: '/book',
      goal: { start: { marker: 'booking-form' }, done: { marker: 'booking-done' } },
      steps: [
        { choose: 'service', from: 'services', schema: { type: 'string' } },
        { confirm: 'book-button' },
      ],
    },
  ],
  catalogs: [{ id: 'services', url: '/services', key: 'service-row' }],
  briefs: [{ slug: 'book', title: 'Book', summary: 'Pick a service.', journeys: ['book'] }],
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
};

describe('brief()', () => {
  it.each(Object.keys(cases))('%s', (name) => run(name, { brief, clearBriefs }));

  it("asks StepHook for the site's bundle when no endpoint is given, and checks it with StepHook's keys", async () => {
    const real = globalThis.fetch;
    const asked: string[] = [];
    const { signingKeys } = await createBundleKeys('not-stephook');
    const file = await signBundle(JSON.stringify(site), signingKeys);
    globalThis.fetch = (input) => {
      asked.push(String(input));
      return Promise.resolve(new Response(JSON.stringify(file), { status: 200 }));
    };
    clearBriefs();
    try {
      const request = new Request('https://salon.example/steps/book');
      const response = await brief(request, { siteKey: 'use1 abc' });
      // Signed, but not by StepHook.
      expect(response.status).toBe(502);
      expect(asked).toEqual(['https://cdn.stephook.com/v1/use1%20abc/bundle.json']);
    } finally {
      globalThis.fetch = real;
    }
  });

  it('serves the text that `renderBrief` writes, with both signatures checked', async () => {
    const real = globalThis.fetch;
    const { publicKeys, signingKeys } = await createBundleKeys('test');
    const file = await signBundle(JSON.stringify(site), signingKeys);
    globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify(file), { status: 200 }));
    clearBriefs();
    try {
      const get = (keys: typeof publicKeys) =>
        brief(new Request('https://salon.example/steps/book'), {
          siteKey: site.site,
          endpoint: 'https://cdn.test/v1',
          publicKeys: keys,
        });
      const written = renderBrief(site.briefs[0]!, site.journeys, {
        host: 'salon.example',
        allowedHosts: site.allowedHosts!,
        settings: site.settings,
        catalogs: site.catalogs,
      });
      expect(await (await get(publicKeys)).text()).toBe(written.ok && written.markdown);
      clearBriefs();
      // A file that lacks the signature of an algorithm the keys require is not used.
      const lacking = { ...file, signatures: file.signatures.slice(0, 1) };
      globalThis.fetch = () =>
        Promise.resolve(new Response(JSON.stringify(lacking), { status: 200 }));
      expect((await get(publicKeys)).status).toBe(502);
    } finally {
      globalThis.fetch = real;
    }
  });

  it('treats a bundle longer than 4 MB as no answer', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(new Response('x'.repeat(4 * 1024 * 1024 + 1), { status: 200 }));
    clearBriefs();
    try {
      const response = await brief(new Request('https://salon.example/steps/book'), {
        siteKey: 'use1_abc',
      });
      expect(response.status).toBe(502);
    } finally {
      globalThis.fetch = real;
    }
  });
});

/** The built package (`pnpm build` first), as a plain script. */
const script = new URL('./server-brief.cases.mjs', import.meta.url).pathname;
const has = (runtime: string) => spawnSync(runtime, ['--version']).status === 0;
const count = Object.keys(cases).length;

describe('the built server entry, as a plain script', () => {
  it('passes every case on Node', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [script]);
    expect(stdout.trim()).toBe(`ok ${count}`);
  });

  // Run where the runtime is installed. CI has Node only.
  it.runIf(has('bun'))('passes every case on Bun', async () => {
    const { stdout } = await promisify(execFile)('bun', [script]);
    expect(stdout.trim()).toBe(`ok ${count}`);
  });

  it.runIf(has('deno'))('passes every case on Deno', async () => {
    const { stdout } = await promisify(execFile)('deno', ['run', '--allow-read', script]);
    expect(stdout.trim()).toBe(`ok ${count}`);
  });
});
