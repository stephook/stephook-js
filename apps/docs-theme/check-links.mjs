import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { halfOf } from './halves.mjs';

/** Every link from a built half (`dist`, built with this `base`) to the other one, and the pages it is on. */
export function linksToOtherHalf(dist, base) {
  const links = new Map();
  for (const page of globSync('**/*.html', { cwd: dist, exclude: ['pagefind/**'] })) {
    const html = readFileSync(join(dist, page), 'utf8');
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="(\/[^"]*)"/g)) {
      const [path] = href.split(/[?#]/);
      if (halfOf(path) === halfOf(base)) continue;
      links.set(href, [...(links.get(href) ?? []), page]);
    }
  }
  return links;
}

/**
 * The links in `links` that the other half, live at `origin`, doesn't answer: a page that isn't
 * there, or a heading that isn't on it. A network failure throws, since it says nothing about a link.
 */
export async function brokenLinks(links, origin, request = fetch) {
  const pages = new Map();
  const load = (path) => {
    if (!pages.has(path)) {
      pages.set(
        path,
        request(new URL(path, origin)).then(async (response) => {
          if (response.status === 404) return undefined;
          if (!response.ok) throw new Error(`${path} answered ${response.status}`);
          return response.text();
        }),
      );
    }
    return pages.get(path);
  };
  const broken = await Promise.all(
    [...links.keys()].map(async (href) => {
      const [address, heading] = href.split('#');
      const html = await load(address);
      const found = html !== undefined && (!heading || html.includes(`id="${heading}"`));
      return found ? [] : [href];
    }),
  );
  return broken.flat();
}
