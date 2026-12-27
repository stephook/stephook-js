import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// What the quickstart in the docs tells a reader to do, and what it says they will see.
// `fixtures/bundle.json` is what `stephook pull` wrote for the journey it describes.

const root = fileURLToPath(new URL('..', import.meta.url));

test('the overlay runs the journey, which stops at the button the person presses', async ({
  page,
}) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const { hostname } = new URL(request.url());
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') outside.push(request.url());
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'StepHook' }).click();
  await page
    .getByLabel('Arguments for book-a-visit')
    .fill('{ "day": "2027-03-01", "service": "tyres" }');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2027-03-01');
  await expect(page.getByRole('combobox')).toHaveValue('tyres');
  await expect(page.getByText('Running (test): at book')).toBeVisible();
  await expect(page.getByText('Booked:')).toBeHidden();

  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await expect(page.getByText('Booked: tyres on 2027-03-01.')).toBeVisible();
  await expect(page.getByText('Last run: completed, goal met')).toBeVisible();
  expect(outside).toEqual([]);
});

test('the check passes, and names a marker that goes missing', () => {
  const copy = mkdtempSync(join(tmpdir(), 'stephook-quickstart-'));
  const bin = join(root, 'node_modules/stephook/bin.js');
  const check = () => {
    try {
      return execFileSync('node', [bin, 'check', '--file', 'fixtures/bundle.json'], {
        cwd: copy,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      return (error as { stdout: string }).stdout;
    }
  };
  try {
    for (const file of ['index.html', 'src', 'fixtures', 'stephook.config.ts', 'package.json']) {
      cpSync(join(root, file), join(copy, file), { recursive: true });
    }
    execFileSync('git', ['init', '--quiet'], { cwd: copy });
    expect(check()).toContain('No problems in fixtures/bundle.json');

    const page = join(copy, 'index.html');
    const html = readFileSync(page, 'utf8');
    writeFileSync(page, html.replace('data-stephook="service"', 'data-stephook="kind"'));
    expect(check()).toContain('step "service", uses data-stephook="service"');
  } finally {
    rmSync(copy, { recursive: true });
  }
});
