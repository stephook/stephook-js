/** The package's entry points, built: run `pnpm build` first. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build as vite, type Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

const dist = (file: string) => fileURLToPath(new URL(`../dist/${file}`, import.meta.url));

describe('the package root', () => {
  it('holds types only, with no runtime code', () => {
    expect(readFileSync(dist('index.js'), 'utf8').trim()).toBe('');
    expect(readFileSync(dist('index.d.ts'), 'utf8')).not.toMatch(/declare const|function /);
  });
});

describe('the testing entry', () => {
  it('is built for Node, and no page entry holds any of it', async () => {
    const testing = readFileSync(dist('testing.js'), 'utf8');
    expect(testing).toContain('is for Playwright tests');
    for (const file of ['browser.js', 'browser.global.js']) {
      expect(readFileSync(dist(file), 'utf8')).not.toContain('is for Playwright tests');
    }
  });
});

describe('the dev entry', () => {
  it('holds the overlay, and no page entry holds any of it', () => {
    expect(readFileSync(dist('dev.js'), 'utf8')).toContain('stephook-dev-overlay');
    for (const file of ['browser.js', 'browser.global.js', 'testing.js']) {
      expect(readFileSync(dist(file), 'utf8')).not.toContain('stephook-dev-overlay');
    }
  });
});

describe('the browser entry', () => {
  it('pulls in no overlay, in a Vite app', async () => {
    const root = fileURLToPath(new URL('./fixtures/vite-app', import.meta.url));
    const result = (await vite({
      root,
      logLevel: 'silent',
      configFile: false,
      build: { write: false, minify: false },
    })) as Rollup.RollupOutput;
    const code = result.output.map((file) => ('code' in file ? file.code : '')).join('\n');
    expect(code).toMatch(/webmcp/);
    expect(code).not.toContain('stephook-dev-overlay');
  });
});

describe('the script-tag build', () => {
  const code = readFileSync(dist('browser.global.js'), 'utf8');

  it('is one file, with no code to load from anywhere else', () => {
    expect(code).not.toMatch(/\bimport\(|\bimport\s*\{|\bimport\s*["']/);
    // The debug validator would add Zod: the npm build keeps it.
    expect(code).not.toMatch(/ZodError|zod/);
  });
});
