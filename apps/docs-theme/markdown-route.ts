import { join } from 'node:path';
import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';
import { agentMarkdown } from './agent-markdown';

// Every page is also served as Markdown at the same address plus `.md`, for coding agents.
export const getStaticPaths = (async () => {
  const pages = await getCollection('docs', ({ data }) => !(import.meta.env.PROD && data.draft));
  return pages.map((page) => ({ params: { slug: page.id }, props: { page } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { page } = props as Awaited<ReturnType<typeof getStaticPaths>>[number]['props'];
  const body = agentMarkdown({
    title: page.data.title,
    description: page.data.description,
    body: page.body ?? '',
    file: page.filePath ? join(process.cwd(), page.filePath) : undefined,
  });
  return new Response(body, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
};
