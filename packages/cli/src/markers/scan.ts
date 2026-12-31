import { open, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { keylessInitsIn, unknownOptionsIn, variablesIn } from './variables';
import { git } from '../git';

/**
 * Finds `data-stephook` values by plain text search, the same in any framework or template
 * language. A key built at run time (from a variable or a template string) can't be found, by
 * design: only literal keys are reported, also where code picks one of them.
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
  /data-stephook["']?\s*[=:]\s*\{?\s*(?:["']\s*)?(?:(["'`])([a-z0-9-]{1,64})\1|([a-z0-9-]{1,64})(?=[\s>/]))/g;
/** The DOM's own ways to set the attribute from a script: `dataset` and `setAttribute`. */
const SCRIPTED = [
  /dataset\.stephook\s*=\s*(["'`])([a-z0-9-]{1,64})\1/g,
  /setAttribute\(\s*["']data-stephook["']\s*,\s*(["'`])([a-z0-9-]{1,64})\1/g,
];
/** What code sets the attribute to, where it picks between keys: `isTyre ? 'tyre-size' : 'mileage'`. */
const PICKED = [
  /data-stephook["']?\s*=\s*\{([^{}<>]{1,400})\}/g,
  /data-stephook\s*=\s*"([^"<>]{1,400})"/g,
  /(?:dataset\.stephook\s*=(?!=)|setAttribute\(\s*["']data-stephook["']\s*,)\s*((?:[^;\n{}]|\n\s*(?=[?:|])){1,400})/g,
];
/** A key in quotes that such an expression can end up as. */
const PICK = /[?:|]\s*(["'`])([a-z0-9-]{1,64})\1/g;
const VALUE = /data-stephook-id\b/;
/** A file without this holds no marker. */
const MARKED = /data-stephook|dataset\.stephook/;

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

/** A variable the source gives a function for, for journeys to fill a field with. */
export interface FoundVariable {
  name: string;
  /** Where it is given, relative to the repository's root, with `/`. */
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
  /** Whether the site routes with `#`, by the router its source makes. */
  hashRouting: boolean;
}

const VALUE_LITERAL =
  /data-stephook-id["']?\s*[=:]\s*\{?\s*(?:["']\s*)?(["'`])([^"'`$\n]{1,256})\1/g;
const SCRIPTED_VALUE = /\bstephookId\b/;
const FIELD_WITH_VALUE = /<(input|textarea|select)\b[^>]*data-stephook-id\b/g;
const SECRET =
  /type\s*=\s*\{?\s*["']password["']|autoComplete\s*=\s*\{?\s*["'][^"']*\b(cc-|(current|new)-password|one-time-code)/i;
const HASH_ROUTING =
  /\b(createWebHashHistory|createHashRouter|HashRouter|createHashHistory|withHashLocation|useHash\s*:\s*true)\b/;

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** The keys in one file's text, each with whether that element carries a value too. */
export function keysInText(
  text: string,
): { key: string; repeats: boolean; secret: boolean; line: number }[] {
  const found: { key: string; repeats: boolean; secret: boolean; line: number }[] = [];
  const written = [KEY, ...SCRIPTED]
    .flatMap((pattern) => [...text.matchAll(pattern)])
    .map((match) => ({ key: match[2] ?? match[3], at: match.index, length: match[0].length }));
  const picked = PICKED.flatMap((pattern) => [...text.matchAll(pattern)]).flatMap((match) =>
    [...match[1]!.matchAll(PICK)].map(([, , key]) => ({
      key,
      at: match.index,
      length: match[0].length,
    })),
  );
  for (const { key, at, length } of [...written, ...picked].sort((a, b) => a.at - b.at)) {
    if (!key) continue;
    // The element is the text from the `<` before the attribute to the next `<`, within reach.
    const lt = text.lastIndexOf('<', at);
    const start = lt === -1 || at - lt > 1000 ? Math.max(0, at - 300) : lt;
    const nextLt = text.indexOf('<', at + length);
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

/** What else a file says that the check looks at: values and hash routing. */
export function extrasInText(text: string) {
  const values = [...text.matchAll(VALUE_LITERAL)].map((m) => ({
    value: m[2] ?? '',
    line: lineAt(text, m.index),
  }));
  const valuesOnFields = [...text.matchAll(FIELD_WITH_VALUE)].map((m) => lineAt(text, m.index));
  return { values, valuesOnFields, hashRouting: HASH_ROUTING.test(text) };
}

/** The variables one file's text gives StepHook a function for. */
export function variablesInText(text: string): { name: string; line: number }[] {
  return variablesIn(text).map(({ name, at }) => ({ name, line: lineAt(text, at) }));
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
    hashRouting: false,
  };
  let searched = 0;
  for (const file of files) {
    const text = await readText(join(root, file));
    if (text === undefined) continue;
    searched += 1;
    const source = relative(base, join(root, file)).split(sep).join('/');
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
    result.hashRouting ||= extras.hashRouting;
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

/** What is wrong where `init` has no site key, after the file and line. */
export const NO_KEY =
  'starts StepHook without a site key, so visitors get no journey: pass `siteKey: config.siteKey` from stephook.config.ts';

export interface Setup {
  siteKeys: { key: string; file: string; line: number }[];
  /** What `stephook.init` is given and doesn't have. */
  unknownOptions: { name: string; file: string; line: number }[];
  /** Where `stephook.init` is given no site key. */
  keylessInits: { file: string; line: number }[];
}

/**
 * How the source sets StepHook up. A placeholder from a sample, a key for another site or a key in
 * an option that `init` doesn't have is the usual reason nothing loads.
 */
export async function setupInSource(root: string): Promise<Setup> {
  const { files, base } = await sourceFiles(root);
  const found: Setup = { siteKeys: [], unknownOptions: [], keylessInits: [] };
  for (const file of files) {
    if (/stephook\.config\.[cm]?[jt]s$/.test(file)) continue;
    const text = await readText(join(root, file));
    if (text === undefined) continue;
    const source = relative(base, join(root, file)).split(sep).join('/');
    for (const m of text.matchAll(SITE_KEY_LITERAL)) {
      found.siteKeys.push({ key: m[2] ?? '', file: source, line: lineAt(text, m.index) });
    }
    for (const { name, at } of unknownOptionsIn(text)) {
      found.unknownOptions.push({ name, file: source, line: lineAt(text, at) });
    }
    for (const at of keylessInitsIn(text)) {
      found.keylessInits.push({ file: source, line: lineAt(text, at) });
    }
  }
  return found;
}
