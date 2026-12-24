import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { brokenLinks, linksToOtherHalf } from '../check-links.mjs';
import { halfOf } from '../halves.mjs';
import { isOtherHalf } from '../index.mjs';

test.each([
  ['/', 'Developers'],
  ['/sdk/variables/', 'Developers'],
  ['/product-teams', 'Product'],
  ['/product-teams/', 'Product'],
  ['/product-teams/results/', 'Product'],
  ['/product-teams-old/', 'Developers'],
])('%s belongs to %s', (path, label) => {
  expect(halfOf(path).label).toBe(label);
});

test('only links to the other half are left to the live check', () => {
  const developers = isOtherHalf('/');
  const product = isOtherHalf('/product-teams');
  expect(developers({ link: '/product-teams/results/#rollbacks' })).toBe(true);
  expect(product({ link: '/sdk/' })).toBe(true);
  for (const link of ['/sdk/', '#here', '../sdk/', 'https://example.com/product-teams/']) {
    expect(developers({ link }), link).toBe(false);
  }
  expect(product({ link: '/product-teams/results/' })).toBe(false);
});

test('a missing page and a missing heading are broken links', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'docs-'));
  writeFileSync(
    join(dist, 'index.html'),
    '<a class="x" href="/product-teams/a/">a</a> <a href="/product-teams/a/#yes">b</a>' +
      '<a href="/product-teams/a/#no">c</a> <a href="/product-teams/gone/">d</a> <a href="/sdk/">e</a>',
  );
  const links = linksToOtherHalf(dist, '/');
  expect(links.size).toBe(4);
  const live = async ({ pathname }: URL) =>
    pathname === '/product-teams/a/'
      ? new Response('<h2 id="yes">')
      : new Response('', { status: 404 });
  expect(await brokenLinks(links, 'https://docs.example', live)).toEqual([
    '/product-teams/a/#no',
    '/product-teams/gone/',
  ]);
});

test('a site that is down is an error, not a broken link', async () => {
  const down = async () => new Response('', { status: 503 });
  const links = new Map([['/product-teams/', ['index.html']]]);
  await expect(brokenLinks(links, 'https://docs.example', down)).rejects.toThrow('503');
});
