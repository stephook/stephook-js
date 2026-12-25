import { readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findConfig } from '@stephook/protocol/local';
import { isBriefPrefix } from './briefs';
import { CliError } from './context';

export { findConfig };

/** What the CLI reads from `stephook.config.ts`. */
export interface Config {
  /** The site key of the environment this repository's pages use. Public. */
  siteKey?: string;
  /** How serious each of `stephook check`'s checks is, by its id: `off`, `warn` or `error`. */
  checks?: Record<string, 'off' | 'warn' | 'error'>;
  /** Where the site serves its briefs, as set in the dashboard: `/steps` unless it says otherwise. */
  briefPrefix?: string;
}

export interface Project {
  /** The folder that holds the config file, or the folder the command ran in when there is none. */
  root: string;
  configPath?: string;
  config: Config;
}

/** The config files the CLI has told Node to read as ES modules, by URL without a query. */
const esmConfigs = new Set<string>();
let hooked = false;

/**
 * Imports the config, which is always an ES module. Node guesses a `.ts` or `.js` file's module
 * type from `package.json`: with no `"type"` it reparses the file and prints a warning, and with
 * `"type": "commonjs"` the config's `export default` fails. A load hook tells Node the type of the
 * config file only, so neither happens. Node strips a TypeScript config's types, as it does any
 * `.ts` file.
 */
async function importConfig(configPath: string): Promise<{ default?: unknown }> {
  const url = pathToFileURL(configPath).href;
  esmConfigs.add(url);
  if (!hooked) {
    hooked = true;
    registerHooks({
      load(target, context, next) {
        if (!esmConfigs.has(target.split('?')[0]!)) return next(target, context);
        const format = target.split('?')[0]!.endsWith('.ts') ? 'module-typescript' : 'module';
        return next(target, { ...context, format });
      },
    });
  }
  return (await import(`${url}?at=${process.hrtime.bigint()}`)) as { default?: unknown };
}

export async function loadProject(cwd: string): Promise<Project> {
  const configPath = findConfig(cwd);
  if (!configPath) return { root: cwd, config: {} };
  let module: { default?: unknown };
  try {
    module = await importConfig(configPath);
  } catch (error) {
    throw new CliError(`Could not load ${basename(configPath)}: ${(error as Error).message}`);
  }
  const value = module.default;
  if (value !== undefined && (typeof value !== 'object' || value === null)) {
    throw new CliError(`${basename(configPath)} must export an object as its default export.`);
  }
  const config = (value ?? {}) as Record<string, unknown>;
  if (config.siteKey !== undefined && typeof config.siteKey !== 'string') {
    throw new CliError(`siteKey in ${basename(configPath)} must be a string.`);
  }
  if (config.checks !== undefined) {
    const checks = config.checks;
    const valid =
      typeof checks === 'object' &&
      checks !== null &&
      Object.values(checks).every(
        (level) => level === 'off' || level === 'warn' || level === 'error',
      );
    if (!valid) {
      throw new CliError(
        `checks in ${basename(configPath)} must map check ids to 'off', 'warn' or 'error'.`,
      );
    }
  }
  if (
    config.briefPrefix !== undefined &&
    (typeof config.briefPrefix !== 'string' || !isBriefPrefix(config.briefPrefix))
  ) {
    throw new CliError(
      `briefPrefix in ${basename(configPath)} must be a path such as '/steps', with no trailing /.`,
    );
  }
  return { root: dirname(configPath), configPath, config: config as Config };
}

const SITE_KEY = /^[a-z0-9]+_[a-z0-9]+$/;

export function isSiteKey(value: string): boolean {
  return SITE_KEY.test(value);
}

/** The source with its comments blanked out, each character in its place. Strings stay. */
const withoutComments = (source: string) =>
  source.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (found, text: string | undefined) => text ?? found.replace(/[^\n]/g, ' '),
  );

/**
 * Sets `siteKey` in the config file and returns the file's path. A new file holds only the key. In
 * a file that exists, the line with `siteKey` is changed, or one is added at the top of the default
 * export. A file the CLI can't change safely is left alone, and the error says what to add.
 */
export async function writeSiteKey(project: Project, siteKey: string): Promise<string> {
  if (!isSiteKey(siteKey)) throw new CliError(`Not a site key: ${siteKey}`);
  const line = `siteKey: '${siteKey}'`;
  if (!project.configPath) {
    const path = join(project.root, 'stephook.config.ts');
    await writeFile(path, `export default {\n  ${line},\n};\n`);
    return path;
  }
  const source = await readFile(project.configPath, 'utf8');
  const existing = /(["']?)siteKey\1\s*:\s*(["'`])[^"'`\n]*\2/;
  // A commented-out key is not the one in use.
  const code = withoutComments(source);
  const found = existing.exec(code);
  let next: string | undefined;
  if (found) {
    next = `${source.slice(0, found.index)}${line}${source.slice(found.index + found[0].length)}`;
  } else {
    const opening = /export\s+default\s+(?:defineConfig\(\s*)?\{[ \t]*\n?/;
    const match = opening.exec(code);
    if (match) {
      const at = match.index + match[0].length;
      const newline = match[0].endsWith('\n') ? '' : '\n';
      next = `${source.slice(0, at)}${newline}  ${line},\n${source.slice(at)}`;
    }
  }
  if (next === undefined) {
    throw new CliError(
      `Could not add the site key to ${basename(project.configPath)}. Add this to its default export:\n  ${line},`,
    );
  }
  await writeFile(project.configPath, next);
  return project.configPath;
}
