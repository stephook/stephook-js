import { stephook } from '@stephook/sdk/browser';
// From the source, for the place where a tool answers without running, which nothing public names.
import { createPageWrap } from '../../../packages/sdk/src/wrap-page';
import type { Library, Wrap } from './library';

const libraries: Record<string, () => Promise<{ start: Library }>> = {
  'own-loop': () => import('./own-loop'),
  copilotkit: () => import('./copilotkit'),
  'assistant-ui': () => import('./assistant-ui'),
  'tanstack-ai': () => import('./tanstack-ai'),
  'openai-realtime': () => import('./openai-realtime'),
};

/** `wrap` with nothing published, whose tools all answer without running. */
const noop: Wrap = (tools) =>
  createPageWrap(
    {
      bus: { emit: () => undefined },
      layers: { bundle: () => undefined, halted: () => false },
      client: () => undefined,
      watchers: new Set(),
    },
    () => ({ value: 'Nothing was done.' }),
  )(tools);

const page = {
  given: [] as unknown[],
  /** Settles once the published words are there. */
  ready: undefined as Promise<void> | undefined,
  /** One message to the bot. */
  ask: undefined as (() => Promise<unknown>) | undefined,
  async start(name: string, how: { noop?: boolean; fails?: boolean; wait?: boolean } = {}) {
    const { start } = await libraries[name]!();
    page.ready = stephook.init({ siteKey: 'us1_abcdefghij0123456789' });
    if (how.wait !== false) await page.ready;
    page.ask = await start(
      async (input) => {
        page.given.push(input);
        if (how.fails) throw new Error('no such order');
        return 'shipped';
      },
      how.noop ? noop : stephook.wrap,
    );
  },
};
export type TestPage = typeof page;
Object.assign(window, { page });
