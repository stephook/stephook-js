import { execFile } from 'node:child_process';
import { open, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/**
 * Finds `data-stephook` values by plain text search, the same in any framework or template
 * language. A key built at run time (from a variable or a template string) can't be found, by
 * design: only literal keys are reported.
 *
 * Up to SDK 0.8 the attributes were `data-stephook-key` and `data-stephook-value`. The SDK still
 * reads those, so they are found too.
 */

/** Folders that hold dependencies or build output, never a site's own source. */
export const SKIPPED_DIRS = new Set([
  'node_modules',
  '.git',
  '.stephook',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.astro',
  '.turbo',
  '.vercel',
  '.netlify',
  '.cache',
  '.parcel-cache',
]);

const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|woff2?|ttf|otf|eot|mp[34]|webm|mov|wav|ogg|pdf|zip|gz|tgz|br|zst|wasm|exe|dll|so|dylib|jar|class|psd|sketch|fig|lock|db|sqlite)$/i;
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * The attribute, an `=` or `:` (an attribute, or a key in an object of props), an optional `{` for
 * JSX, an optional outer quote for a bound attribute (`:data-stephook="'x'"`), then the value in
 * quotes. An unquoted value counts only where HTML allows it, so a JSX variable never matches.
 */
const KEY =
  /data-stephook(?:-key)?["']?\s*[=:]\s*\{?\s*(?:["']\s*)?(?:(["'`])([a-z0-9-]{1,64})\1|([a-z0-9-]{1,64})(?=[\s>/]))/g;
/** The DOM's own ways to set the attribute from a script: `dataset` and `setAttribute`. */
const SCRIPTED = [
  /dataset\.stephook(?:Key)?\s*=\s*(["'`])([a-z0-9-]{1,64})\1/g,
  /setAttribute\(\s*["']data-stephook(?:-key)?["']\s*,\s*(["'`])([a-z0-9-]{1,64})\1/g,
];
const VALUE = /data-stephook-(?:id|value)\b/;
/** A file without this holds no marker. */
const MARKED = /data-stephook|dataset\.stephook/;
/** An attribute under its old name, however it is set. A mention in prose doesn't count. */
const OLD_NAME = /data-stephook-(?:key|value)["']?\s*[=:,]|dataset\.stephook(?:Key|Value)\b/;
/** `stephook.setVariable('phone', …)`: the page gives a value. Only a name written out is found. */
const VARIABLE = /\bstephook\w*\s*[?!]?\.\s*setVariable\s*\(\s*(["'`])([^"'`$\n]{1,100})\1/g;

export interface FoundKey {
  key: string;
  /** Some element with this key also carries `data-stephook-id`: one per row of a list. */
  repeats: boolean;
  /** Where it was found, relative to the repository's root, with `/`. */
  sources: string[];
  /** The first place in each file, for reports that point at a line. */
  at: Place[];
  /** Some element with this key is a password, payment or one-time-code field. */
  secret: boolean;
}

/** A variable the source sets, for journeys to fill a field with. */
export interface FoundVariable {
  name: string;
  /** Where it is set, relative to the repository's root, with `/`. */
  sources: string[];
  /** The first place in each file. */
  at: Place[];
}

export interface Place {
  file: string;
  line: number;
}

export interface ScanResult {
  keys: FoundKey[];
  variables: FoundVariable[];
  files: number;
  /** The folder paths are relative to: the repository's root, or the folder scanned. */
  base: string;
  /** Literal `data-stephook-id`s, which must be public ids. */
  values: (Place & { value: string })[];
  /** `data-stephook-id` on a form field, where a value is what the user types. */
  valuesOnFields: Place[];
  /** The first old attribute name in each file: `data-stephook-key` or `data-stephook-value`. */
  oldNames: Place[];
  /** Signs that the site routes with `#`. */
  hashRouting: Place[];
  /** Every file named `llms.txt`, with its path from `base` and its text. */
  llmsTxt: { file: string; text: string }[];
}

const VALUE_LITERAL =
  /data-stephook-(?:id|value)["']?\s*[=:]\s*\{?\s*(?:["']\s*)?(["'`])([^"'`$\n]{1,256})\1/g;
const SCRIPTED_VALUE = /\bstephook(?:Id|Value)\b/;
const FIELD_WITH_VALUE = /<(input|textarea|select)\b[^>]*data-stephook-(?:id|value)\b/g;
const SECRET =
  /type\s*=\s*\{?\s*["']password["']|autoComplete\s*=\s*\{?\s*["'][^"']*\b(cc-|(current|new)-password|one-time-code)/i;
const HASH_ROUTING =
  /\b(createWebHashHistory|createHashRouter|HashRouter|createHashHistory|withHashLocation|useHash\s*:\s*true)\b/g;

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** The keys in one file's text, each with whether that element carries a value too. */
export function keysInText(
  text: string,
): { key: string; repeats: boolean; secret: boolean; line: number }[] {
  const found: { key: string; repeats: boolean; secret: boolean; line: number }[] = [];
  const matches = [KEY, ...SCRIPTED]
    .flatMap((pattern) => [...text.matchAll(pattern)])
    .sort((a, b) => a.index - b.index);
  for (const match of matches) {
    const key = match[2] ?? match[3];
    if (!key) continue;
    const at = match.index;
    // The element is the text from the `<` before the attribute to the next `<`, within reach.
    const lt = text.lastIndexOf('<', at);
    const start = lt === -1 || at - lt > 1000 ? Math.max(0, at - 300) : lt;
    const nextLt = text.indexOf('<', at + match[0].length);
    const end = nextLt === -1 || nextLt - at > 1000 ? Math.min(text.length, at + 1000) : nextLt;
    const element = text.slice(start, end);
    found.push({
      key,
      repeats: VALUE.test(element) || SCRIPTED_VALUE.test(element),
      secret: SECRET.test(element),
      line: lineAt(text, at),
    });
  }
  return found;
}

/** What else a file says that the check looks at: values, old names, hash routing. */
export function extrasInText(text: string) {
  const values = [...text.matchAll(VALUE_LITERAL)].map((m) => ({
    value: m[2] ?? '',
    line: lineAt(text, m.index),
  }));
  const valuesOnFields = [...text.matchAll(FIELD_WITH_VALUE)].map((m) => lineAt(text, m.index));
  const hashRouting = [...text.matchAll(HASH_ROUTING)].map((m) => lineAt(text, m.index));
  const old = OLD_NAME.exec(text);
  const oldNames = old ? [lineAt(text, old.index)] : [];
  return { values, valuesOnFields, oldNames, hashRouting };
}

/** The variables one file's text sets. */
export function variablesInText(text: string): { name: string; line: number }[] {
  return [...text.matchAll(VARIABLE)].map((m) => ({ name: m[2]!, line: lineAt(text, m.index) }));
}

const git = (cwd: string, args: string[]) =>
  new Promise<string | undefined>((resolve) => {
    execFile('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) =>
      resolve(error ? undefined : stdout),
    );
  });

/** Whether `dir` is in a git repository, whose files git can list. */
export async function isInRepository(dir: string): Promise<boolean> {
  return (await git(dir, ['rev-parse', '--show-toplevel'])) !== undefined;
}

function skipped(path: string): boolean {
  return path.split(/[\\/]/).some((part) => SKIPPED_DIRS.has(part)) || BINARY.test(path);
}

async function walk(root: string, dir = root, files: string[] = []): Promise<string[]> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) await walk(root, join(dir, entry.name), files);
    } else if (entry.isFile() && !BINARY.test(entry.name)) {
      files.push(relative(root, join(dir, entry.name)));
    }
  }
  return files;
}

/**
 * The files to search under `root`: what git tracks or would track (so `.gitignore` holds), or
 * every file when `root` is not in a repository. Dependencies and build output are always left out.
 */
async function sourceFiles(root: string): Promise<{ files: string[]; base: string }> {
  const top = (await git(root, ['rev-parse', '--show-toplevel']))?.trim();
  const listed = top
    ? await git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    : undefined;
  if (top && listed !== undefined) {
    return { files: listed.split('\0').filter((path) => path && !skipped(path)), base: top };
  }
  return { files: await walk(root), base: root };
}

async function readText(path: string): Promise<string | undefined> {
  const handle = await open(path, 'r').catch(() => undefined);
  if (!handle) return undefined;
  try {
    const stats = await handle.stat();
    // git lists a link to a folder, and a submodule, as one path: there is no text in either.
    if (!stats.isFile() || stats.size > MAX_BYTES) return undefined;
    const buffer = await handle.readFile();
    if (buffer.subarray(0, 8000).includes(0)) return undefined;
    return buffer.toString('utf8');
  } finally {
    await handle.close();
  }
}

const byFile = (a: Place, b: Place) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);

export async function scanMarkers(root: string): Promise<ScanResult> {
  const { files, base } = await sourceFiles(root);
  const keys = new Map<
    string,
    { repeats: boolean; secret: boolean; sources: Set<string>; at: Place[] }
  >();
  const variables = new Map<string, Place[]>();
  const result: Omit<ScanResult, 'keys' | 'variables' | 'files' | 'base'> = {
    values: [],
    valuesOnFields: [],
    oldNames: [],
    hashRouting: [],
    llmsTxt: [],
  };
  let searched = 0;
  for (const file of files) {
    const text = await readText(join(root, file));
    if (text === undefined) continue;
    searched += 1;
    const source = relative(base, join(root, file)).split(sep).join('/');
    if (source === 'llms.txt' || source.endsWith('/llms.txt')) {
      result.llmsTxt.push({ file: source, text });
    }
    if (MARKED.test(text)) {
      for (const { key, repeats, secret, line } of keysInText(text)) {
        const entry = keys.get(key) ?? {
          repeats: false,
          secret: false,
          sources: new Set<string>(),
          at: [],
        };
        entry.repeats ||= repeats;
        entry.secret ||= secret;
        if (!entry.sources.has(source)) entry.at.push({ file: source, line });
        entry.sources.add(source);
        keys.set(key, entry);
      }
    }
    for (const { name, line } of variablesInText(text)) {
      const at = variables.get(name) ?? [];
      if (!at.some(({ file }) => file === source)) at.push({ file: source, line });
      variables.set(name, at);
    }
    const extras = extrasInText(text);
    result.values.push(...extras.values.map((v) => ({ ...v, file: source })));
    result.valuesOnFields.push(...extras.valuesOnFields.map((line) => ({ file: source, line })));
    result.oldNames.push(...extras.oldNames.map((line) => ({ file: source, line })));
    result.hashRouting.push(...extras.hashRouting.map((line) => ({ file: source, line })));
  }
  return {
    keys: [...keys]
      .map(([key, { repeats, secret, sources, at }]) => ({
        key,
        repeats,
        secret,
        sources: [...sources].sort(),
        at: at.sort(byFile),
      }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    variables: [...variables]
      .map(([name, at]) => ({
        name,
        sources: at.map(({ file }) => file).sort(),
        at: at.sort(byFile),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : 1)),
    files: searched,
    base,
    ...result,
  };
}

/** `siteKey: '…'` in code and `data-site-key="…"` on a script tag. */
const SITE_KEY_LITERAL =
  /(?:siteKey["']?\s*:|data-site-key\s*=)\s*\{?\s*(["'`])([^"'`\n]{1,80})\1/g;

/**
 * Site keys written in the source, where a page or a brief route sets one. A placeholder from a
 * sample, or a key for another site, is the usual reason nothing loads.
 */
export async function siteKeysInSource(
  root: string,
): Promise<{ key: string; file: string; line: number }[]> {
  const { files, base } = await sourceFiles(root);
  const found: { key: string; file: string; line: number }[] = [];
  for (const file of files) {
    if (/stephook\.config\.[cm]?[jt]s$/.test(file)) continue;
    const text = await readText(join(root, file));
    if (text === undefined || !(text.includes('siteKey') || text.includes('data-site-key')))
      continue;
    const source = relative(base, join(root, file)).split(sep).join('/');
    for (const m of text.matchAll(SITE_KEY_LITERAL)) {
      found.push({ key: m[2] ?? '', file: source, line: lineAt(text, m.index) });
    }
  }
  return found;
}
