// Fails when a script tag in the README, the docs or the examples pins an SDK version with an integrity hash that
// differs from the file published on npm (which jsDelivr serves unchanged).
import { execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TAG =
  /@stephook\/sdk@(\d+\.\d+\.\d+[^/\s"']*)\/dist\/browser\.global\.js[\s\S]{0,300}?integrity="(sha384-[^"]+)"/g;

/** Every pinned `{ version, integrity }` in a text. A placeholder such as `VERSION` is skipped. */
export function pins(text) {
  return [...text.matchAll(TAG)].map((m) => ({ version: m[1], integrity: m[2] }));
}

export function sri(bytes) {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'dist' ? [] : walk(p);
    return /\.(md|mdx|html)$/.test(e.name) ? [p] : [];
  });
}

async function published(version) {
  const dir = mkdtempSync(join(tmpdir(), 'sri-'));
  try {
    const url = `https://registry.npmjs.org/@stephook/sdk/-/sdk-${version}.tgz`;
    const res = await globalThis.fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    execFileSync('tar', ['-xz', '-C', dir, 'package/dist/browser.global.js'], {
      input: Buffer.from(await res.arrayBuffer()),
    });
    return readFileSync(join(dir, 'package/dist/browser.global.js'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const problems = [];
  const cache = new Map();
  const files = ['README.md', ...['apps/docs/src/content/docs', 'examples'].flatMap(walk)];
  for (const file of files) {
    for (const pin of pins(readFileSync(file, 'utf8'))) {
      if (!cache.has(pin.version)) cache.set(pin.version, sri(await published(pin.version)));
      if (cache.get(pin.version) !== pin.integrity) {
        problems.push(`${file}: @${pin.version} should be ${cache.get(pin.version)}`);
      }
    }
  }
  if (problems.length) throw new Error(`Wrong integrity hash:\n${problems.join('\n')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
