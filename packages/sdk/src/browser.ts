import { engine } from './engine';
import { links } from './link/read';
import { lazyObserver } from './observer/lazy';
import { createBundleClient } from './bundle';
import { createStephook } from './shell';

const observer = lazyObserver(() => import('./observer').then((each) => each.createObserver()));

/**
 * The browser runtime: `@stephook/sdk/browser`. It never imports the server entry, so a page bundle
 * holds no server code.
 */

/** The SDK. */
export const stephook = createStephook({
  engine,
  observer,
  createBundle: createBundleClient,
  createBeacon: async (target) => (await import('./beacon')).createBeacon(target),
  adapters: {
    async webmcp() {
      // No agent can act on a journey before something observes it.
      await observer.ready();
      return (await import('./adapters/webmcp')).adapter;
    },
    async url() {
      await observer.ready();
      return (await import('./link')).adapter;
    },
  },
  links,
  async performer() {
    // Nothing is done on a page before something observes it.
    await observer.ready();
    return (await import('./perform')).performer;
  },
  async createTool() {
    // A run from the page before goes on only once something observes this one.
    await observer.ready();
    return (await import('./adapters/tool')).createTool;
  },
  hasPage: () => typeof document !== 'undefined',
  recognize: async (isActing) => (await import('./agent')).createRecognizer(isActing),
});

export type * from './index';
