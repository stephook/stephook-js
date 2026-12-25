import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { projectPlace } from '@stephook/protocol/local';
import { expect, test } from 'vitest';
import getQuote from '../src/samples/get-quote.journey.json';

// The Playwright samples run as a reader would run them: from a project whose folder
// in the home folder holds the pulled journey, against the page that the docs show.
test('the Playwright samples pass on the journey and the page the docs show', async () => {
  const project = mkdtempSync(join(tmpdir(), 'stephook-docs-samples-'));
  try {
    const env = { ...process.env, STEPHOOK_DATA_DIR: join(project, 'data') };
    const { dir, bundle } = projectPlace(project, env);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      bundle,
      JSON.stringify({
        site: 'us1_abc123',
        environment: 'production',
        version: 1,
        configHash: '0'.repeat(64),
        journeys: [getQuote],
        catalogs: [],
        briefs: [],
        settings: { journeys: {} },
        killed: { site: false, journeys: [] },
      }),
    );
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        createRequire(import.meta.url).resolve('@playwright/test/cli'),
        'test',
        '--config',
        fileURLToPath(new URL('quote/playwright.config.ts', import.meta.url)),
        '--trace',
        'off',
      ],
      { cwd: project, env: { ...env, TEST_SITE: 'http://127.0.0.1:5305' } },
    );
    expect(stdout).toContain('4 passed');
  } finally {
    rmSync(project, { recursive: true });
  }
}, 60_000);
