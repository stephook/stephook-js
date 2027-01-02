import { gzipSync } from 'node:zlib';
import { build } from 'rolldown';
import { describe, expect, it, vi } from 'vitest';
import { quote, settle } from './fakes';

/**
 * The core ships on every page. Its whole budget is 12 KB gzipped: it went up from 10 KB
 * with the host allow-list and StepHook's global flag, then with targeting by agent, then by 128
 * bytes with the time a bundle is signed for and the signature on the global flag, then by 192 with
 * experiments, then to 12 KB with `wrap`, which has to be there when the page defines its tools, then by 448
 * with what `init` takes for the API tools, whose own code loads later, then by 256 with `trace`, which is
 * asked as each call begins. What a page loads altogether is still at most 20 KB (`.size-limit.json`).
 */
const BUDGET = 12 * 1024 + 704;
/**
 * The observer loads with the first journey. It went up from 6 KB by 192 bytes with runs that go on
 * when the browser brings a page back, and with an answer whose button loads the next page.
 */
const OBSERVER_BUDGET = 6 * 1024 + 192;
/** Loaded only on a site that offers a journey to agents. */
const ADAPTER_BUDGET = 7 * 1024;

describe('the built package', () => {
  it('keeps the adapter, the validator and the signature check out of the core', async () => {
    const { output } = await build({
      input: new URL('../dist/browser.js', import.meta.url).pathname,
      write: false,
      output: { format: 'esm', minify: true },
    });
    const chunks = output.filter((file) => file.type === 'chunk');
    const core = new Set<string>();
    const follow = (name: string) => {
      const chunk = chunks.find(({ fileName }) => fileName === name);
      if (!chunk || core.has(name)) return;
      core.add(name);
      chunk.imports.forEach(follow);
    };
    follow(chunks.find(({ isEntry }) => isEntry)!.fileName);

    const inCore = chunks.filter(({ fileName }) => core.has(fileName));
    // Below the repository, whose own folder may have any name.
    const root = new URL('../../..', import.meta.url).pathname;
    const below = ({ moduleIds }: { moduleIds: string[] }) =>
      moduleIds.map((id) => id.replace(root, ''));
    const modules = inCore.flatMap(below).join('\n');
    const size = gzipSync(inCore.map(({ code }) => code).join('')).length;
    console.info(`SDK core: ${size} bytes gzipped`);
    expect(modules).not.toMatch(/webmcp|perform-|observer-|validate|verify|zod|ajv/);
    const adapter = chunks.find((chunk) =>
      below(chunk).some((id) => /sdk\/dist\/webmcp/.test(id)),
    )!;
    const adapterSize = gzipSync(adapter.code).length;
    console.info(`WebMCP adapter: ${adapterSize} bytes gzipped`);
    expect(adapterSize).toBeLessThanOrEqual(ADAPTER_BUDGET);
    // The adapter only passes a call on: the code that performs is a file of its own.
    expect(below(adapter).join()).not.toMatch(/perform-/);
    const performer = chunks.find((chunk) => below(chunk).some((id) => /dist\/perform-/.test(id)))!;
    expect(performer.isDynamicEntry).toBe(true);
    // Only a browser without WebMCP loads the polyfill.
    expect(below(adapter).join()).not.toMatch(/polyfill/);
    expect(size).toBeLessThanOrEqual(BUDGET);

    const observer = chunks.find(({ moduleIds }) => moduleIds.some((id) => /observer-/.test(id)))!;
    const observerSize = gzipSync(observer.code).length;
    console.info(`Observer: ${observerSize} bytes gzipped`);
    expect(observerSize).toBeLessThanOrEqual(OBSERVER_BUDGET);
    // It only watches: it has no way to add to the page.
    expect(observer.code).not.toMatch(
      /createElement|innerHTML|attachShadow|setAttribute|insertAdjacent|append\(/,
    );
  });

  it('makes no network request without a site key or a settings URL', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('document', {});
    const { stephook } = await import('../src/browser');
    stephook.init({ journeys: [quote] });
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
