import { existsSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { agentMarkdown } from '@stephook/docs-theme/agent-markdown';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = (file: string) => `${root}dist/${file}`;

test('imports and components become plain Markdown', () => {
  const text = agentMarkdown({
    title: 'A page',
    description: 'About it.',
    body: [
      "import { CardGrid, LinkCard } from '@astrojs/starlight/components';",
      '',
      'Intro.',
      '',
      '<CardGrid>',
      '  <LinkCard title="SDK" href="/sdk/" description="Describe tasks." />',
      '</CardGrid>',
    ].join('\n'),
  });
  expect(text).toBe('# A page\n\n> About it.\n\nIntro.\n\n- [SDK](/sdk/): Describe tasks.\n');
});

test('a sample imported with ?raw is written out in full', () => {
  const text = agentMarkdown({
    title: 'Example',
    file: `${root}src/content/docs/examples/get-quote.mdx`,
    body: readFileSync(`${root}src/content/docs/examples/get-quote.mdx`, 'utf8').replace(
      /^---[\s\S]*?---\n/,
      '',
    ),
  });
  expect(text).toContain('```json\n{');
  expect(text).toContain('"id": "get-quote"');
  expect(text).not.toContain('?raw');
  expect(text).not.toContain('<Code');
});

// These read the production build, which the test task runs first.
test('llms.txt, llms-full.txt and a Markdown copy of every page are published', () => {
  expect(existsSync(dist('llms.txt'))).toBe(true);
  expect(existsSync(dist('llms-full.txt'))).toBe(true);
  const pages = globSync('**/index.html', { cwd: `${root}dist`, exclude: ['pagefind/**'] }).map(
    (page) => page.replace(/\/?index\.html$/, '') || 'index',
  );
  expect(pages).not.toHaveLength(0);
  expect(pages.filter((page) => !existsSync(dist(`${page}.md`)))).toEqual([]);
});

test('every page offers the Markdown copy to coding agents', () => {
  const html = readFileSync(dist('get-started/index.html'), 'utf8');
  expect(html).toContain('Copy for your agent');
  expect(html).toContain('data-markdown="/get-started.md"');
});

test('tabs become one section each', () => {
  const text = agentMarkdown({
    title: 'Pick one',
    body: '<div class="tiles">\n<Tabs syncKey="agent">\n<TabItem label="First" icon="star">\n\nOne.\n\n</TabItem>\n<TabItem label="Second">\n\nTwo.\n\n</TabItem>\n</Tabs>\n</div>\n\nAfter.',
  });
  expect(text).toBe('# Pick one\n\n### First\n\nOne.\n\n### Second\n\nTwo.\n\nAfter.\n');
});
