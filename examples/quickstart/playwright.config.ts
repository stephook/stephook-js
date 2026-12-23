import { defineConfig } from '@playwright/test';

const browser = (process.env.STEPHOOK_BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';

// The two servers the quickstart starts: the app's own, and the CLI's with the pulled file.
export default defineConfig({
  testDir: 'tests',
  reporter: 'list',
  use: { baseURL: 'http://localhost:5303' },
  projects: [{ name: browser, use: { browserName: browser } }],
  webServer: [
    {
      command: 'vite --port 5303 --strictPort',
      url: 'http://localhost:5303',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'stephook dev --file fixtures/bundle.json --host localhost:5303',
      url: 'http://127.0.0.1:4319/bundle.json',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
