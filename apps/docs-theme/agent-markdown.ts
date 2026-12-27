import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

type Page = { title: string; description?: string; body: string; file?: string };

const attr = (tag: string, name: string) =>
  new RegExp(`${name}=(?:"([^"]*)"|\\{([^}]*)\\})`).exec(tag)?.slice(1).find(Boolean);

/**
 * A page as plain Markdown for a coding agent: MDX imports and components become text, and a
 * code sample imported with `?raw` is written out in full.
 */
export function agentMarkdown({ title, description, body, file }: Page): string {
  const samples = new Map<string, string>();
  const text = body
    .replace(/^import\s+(\w+)\s+from\s+'([^']+)\?raw';?\s*$/gm, (_, name: string, path: string) => {
      if (file) samples.set(name, readFileSync(resolve(dirname(file), path), 'utf8'));
      return '';
    })
    .replace(/^import\s.+$/gm, '')
    .replace(/<Code\b[^>]*\/>/g, (tag) => {
      const code = samples.get(attr(tag, 'code') ?? '');
      if (code === undefined) return '';
      return `\`\`\`${attr(tag, 'lang') ?? ''}\n${code.trimEnd()}\n\`\`\``;
    })
    .replace(/^[ \t]*<LinkCard\b[^>]*\/>/gm, (tag) => {
      const label = attr(tag, 'title');
      const about = attr(tag, 'description');
      return `- [${label}](${attr(tag, 'href')})${about ? `: ${about}` : ''}`;
    })
    .replace(/^[ \t]*<\/?CardGrid>[ \t]*$/gm, '')
    .replace(/^[ \t]*<div class="tiles">[ \t]*$|^[ \t]*<\/div>[ \t]*$/gm, '')
    // Tabs: one section after another, each under its label.
    .replace(/^[ \t]*<\/?Tabs\b[^>]*>[ \t]*$/gm, '')
    .replace(/^[ \t]*<\/TabItem>[ \t]*$/gm, '')
    .replace(/^[ \t]*<TabItem\b[^>]*>[ \t]*$/gm, (tag) => `### ${attr(tag, 'label')}`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return `# ${title}\n\n${description ? `> ${description}\n\n` : ''}${text}\n`;
}
