import { defineConfig } from 'vitest/config';

// `stephook try` and `stephook look` start a browser of their own each time. On a CI runner that is
// busy with the other packages' tests, the first start takes about 4 seconds, so the default limit
// of 5 seconds is too close. A test that waits for something that never comes still fails.
export default defineConfig({
  test: { testTimeout: 20_000 },
});
