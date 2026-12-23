import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Runs the docs' own Playwright samples, unchanged. `test/test-samples.test.ts` starts it.
export default defineConfig({
  testDir: here('../../src/samples'),
  testMatch: 'test-a-*.ts',
  outputDir: `${process.cwd()}/results`,
  reporter: 'list',
  workers: 1,
  timeout: 15_000,
  use: { baseURL: 'http://127.0.0.1:5304' },
  webServer: { command: `node ${here('server.mjs')}`, url: 'http://127.0.0.1:5304/quote' },
});
