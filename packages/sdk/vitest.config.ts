import { defineConfig } from 'vitest/config';
import { inlineScript } from './inline-script.ts';

// A browser test starts a page, routes a fake origin and loads the SDK into it. In WebKit on a CI
// runner that takes about 3 seconds, and the first test in a file takes longer while the engine
// warms up, so the default 5 seconds is too close. Closing the browser after a file's many pages is
// slow in Firefox too, so hooks get the same room. This is a slow start, not a hang: a test that
// is waiting for something that never comes still fails, just later.
const slowEngine = (process.env.STEPHOOK_BROWSER ?? 'chromium') !== 'chromium';

export default defineConfig({
  plugins: [inlineScript()],
  test: {
    testTimeout: slowEngine ? 20_000 : 5_000,
    hookTimeout: slowEngine ? 30_000 : 10_000,
  },
});
