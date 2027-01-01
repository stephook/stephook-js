import { lazyApi } from './api/lazy';
import { engine } from './engine';
import { lazyObserver } from './observer/lazy';
import { createBundleClient } from './bundle';
import { createStephook } from './shell';
import { createPageWrap } from './wrap-page';

const observer = lazyObserver(() => import('./observer').then((each) => each.createObserver()));

/** The browser runtime: `@stephook/sdk/browser`. */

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
  },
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
  createWrap: createPageWrap,
  createApi: lazyApi(async () => (await import('./api/tools')).createApiTools),
  recognize: async (isActing) => (await import('./agent')).createRecognizer(isActing),
});

export type * from './index';
