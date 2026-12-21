/** `brief()` on Node, case by case, and the same cases as a script on each runtime installed. */
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { brief, clearBriefs } from '../src/server';
import { cases, run } from './server-brief.cases.mjs';

describe('brief()', () => {
  it.each(Object.keys(cases))('%s', (name) => run(name, { brief, clearBriefs }));

  it('names the StepHook address when no endpoint is given', async () => {
    const real = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (input) => {
      asked.push(String(input));
      return Promise.resolve(new Response('# Book\n', { status: 200 }));
    };
    clearBriefs();
    try {
      const request = new Request('https://salon.example/steps/book');
      const response = await brief(request, { siteKey: 'use1 abc' });
      expect(response.status).toBe(200);
      // Without an ETag from StepHook there is none to pass on.
      expect(response.headers.has('ETag')).toBe(false);
      expect(asked).toEqual(['https://cdn.stephook.com/v1/use1%20abc/briefs/book']);
    } finally {
      globalThis.fetch = real;
    }
  });

  it('treats a brief longer than 64 KB as no answer', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response('x'.repeat(65 * 1024), { status: 200 }));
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
