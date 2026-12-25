import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { relative } from 'node:path';
import { validateBundle } from '@stephook/protocol/validate';
import { credential, DEFAULT_ORIGIN, origin } from '../api';
import { findConfig, isSiteKey, loadProject } from '../config';
import { DEFAULT_BRIEF_PREFIX, shadowedStarts } from '../briefs';
import { CliError, type Context } from '../context';
import { versionOf } from '../installed';
import { placeOf, projectBundle } from '../local';
import { MARK, paint } from '../ui';
import { isInRepository, siteKeysInSource } from '../markers/scan';
import { asLocalBundle } from './dev';

type Status = 'ok' | 'warn' | 'fail';

/** Whether a rule's pattern matches a path from its start: `*` is any text, a last `$` the end. */
function matchesRule(pattern: string, path: string): boolean {
  const ends = pattern.endsWith('$');
  const parts = (ends ? pattern.slice(0, -1) : pattern).split('*');
  const source = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}${ends ? '$' : ''}`).test(path);
}

/**
 * Whether robots.txt keeps every crawler out of `path`: the rules of the `*` group, where the longest
 * matching rule wins and `Allow` wins a tie, as RFC 9309 has it.
 */
export function robotsBlocks(robots: string, path: string): boolean {
  let inStar = false;
  let lastWasAgent = false;
  const rules: { allow: boolean; pattern: string }[] = [];
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const field = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (field === 'user-agent') {
      if (!lastWasAgent) inStar = false;
      if (value === '*') inStar = true;
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!inStar || (field !== 'allow' && field !== 'disallow') || value === '') continue;
    rules.push({ allow: field === 'allow', pattern: value });
  }
  let best: { allow: boolean; pattern: string } | undefined;
  for (const rule of rules) {
    if (!matchesRule(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best !== undefined && !best.allow;
}

/** The hosts a page with StepHook connects to, and what is lost when its policy leaves one out. */
const CSP_ORIGINS: Record<string, string> = {
  'https://cdn.stephook.com': 'no journey loads',
  'https://e.stephook.com': 'results never reach StepHook',
};

/**
 * Whether one CSP source expression lets the page connect to `origin`, which is https. A source with
 * no scheme, or with http, matches https too, as browsers read it.
 */
function allowsOrigin(source: string, origin: URL): boolean {
  if (source === '*' || source === 'https:' || source === 'http:') return true;
  const match = /^(?:https?:\/\/)?([^/:\s]+)(?::(\d+|\*))?(?:\/.*)?$/.exec(source);
  if (!match) return false;
  if (match[2] !== undefined && match[2] !== '443' && match[2] !== '*') return false;
  const host = origin.hostname;
  const allowed = match[1]!;
  if (allowed.startsWith('*.')) return host.endsWith(allowed.slice(1)) && host !== allowed.slice(2);
  return host === allowed;
}

/**
 * What a Content-Security-Policy does to StepHook: the origins it leaves out of `connect-src`, or of
 * `default-src` when there is no `connect-src`, and the directives that leave them out. Undefined
 * when no policy in the header has either directive, so connections are not restricted.
 */
export function cspBlocks(csp: string): { directives: string[]; missing: string[] } | undefined {
  const missing = new Set<string>();
  const directives = new Set<string>();
  for (const policy of csp.split(',')) {
    let connect: string[] | undefined;
    let fallback: string[] | undefined;
    for (const part of policy.split(';')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) continue;
      const name = tokens[0]!.toLowerCase();
      const sources = tokens.slice(1).map((source) => source.toLowerCase());
      if (name === 'connect-src' && connect === undefined) connect = sources;
      else if (name === 'default-src' && fallback === undefined) fallback = sources;
    }
    const sources = connect ?? fallback;
    if (sources === undefined) continue;
    const directive = connect !== undefined ? 'connect-src' : 'default-src';
    for (const raw of Object.keys(CSP_ORIGINS)) {
      const origin = new URL(raw);
      if (!sources.some((source) => allowsOrigin(source, origin))) {
        missing.add(raw);
        directives.add(directive);
      }
    }
  }
  if (missing.size === 0) return undefined;
  return { directives: [...directives], missing: [...missing] };
}

/** Whether the CLI runs on this version of Node: 22.18 and later, as `engines` in package.json has it. */
export function supportsNode(version: string): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 18);
}

/** Why the search of the source stopped, with a path from `root`, so no home folder is shown. */
function scanFailure(error: unknown, root: string): string {
  const { code, path } = error as NodeJS.ErrnoException;
  if (!code) return (error as Error).message;
  return path ? `${code} at ${relative(root, path) || '.'}` : code;
}

function siteAddress(url: string): URL {
  try {
    const address = new URL(url);
    if (address.protocol === 'https:' || address.protocol === 'http:') return address;
  } catch {
    // Not an address: the error below says what one looks like.
  }
  throw new CliError('--url is the address of your site, such as https://shop.example.', 2);
}

/**
 * What is set up and what isn't, for a person or an issue report. Reads only. It makes no request
 * to StepHook; with `url`, it reads that site's robots.txt and the page's Content-Security-Policy.
 * Each line is printed as soon as it is known, so a slow check never looks like a hang. With `--json`,
 * it gives the checks at the end, as an array of `{ status, message }`.
 */
export async function doctor(ctx: Context, version: string, url?: string): Promise<number> {
  const json = ctx.report !== undefined;
  const pageUrl = url === undefined ? undefined : siteAddress(url);

  const p = paint(ctx);
  const marks: Record<Status, string> = {
    ok: p.green(MARK.ok),
    warn: p.yellow(MARK.warn),
    fail: p.red(MARK.fail),
  };
  // Backticks mark a command to run: shown in colour, and kept as they are without it.
  const commands = (text: string) =>
    ctx.color ? text.replace(/`([^`]+)`/g, (_, command: string) => p.cyan(command)) : text;
  const count: Record<Status, number> = { ok: 0, warn: 0, fail: 0 };
  const checks: { status: Status; message: string }[] = [];
  const add = (status: Status, message: string) => {
    count[status] += 1;
    if (json) checks.push({ status, message });
    else ctx.out(`${marks[status]} ${commands(message)}`);
  };

  const isSupported = supportsNode(process.versions.node);
  add(
    isSupported ? 'ok' : 'fail',
    `Node ${process.versions.node}, stephook ${version}${isSupported ? '' : ': needs Node 22.18 or later'}`,
  );

  const sdk = await versionOf(ctx.cwd, '@stephook/sdk');
  add(
    sdk ? 'ok' : 'warn',
    sdk ? `@stephook/sdk ${sdk}` : '@stephook/sdk is not installed here (fine for a script tag)',
  );

  const configPath = findConfig(ctx.cwd);
  let root = ctx.cwd;
  let prefix = DEFAULT_BRIEF_PREFIX;
  if (!configPath) {
    add('warn', 'No stephook.config.ts: run `stephook init`');
  } else {
    try {
      const project = await loadProject(ctx.cwd);
      root = project.root;
      prefix = project.config.briefPrefix ?? DEFAULT_BRIEF_PREFIX;
      const where = relative(ctx.cwd, configPath) || configPath;
      add(
        project.config.siteKey ? 'ok' : 'warn',
        project.config.siteKey
          ? `${where} links site key ${project.config.siteKey}`
          : `${where} has no site key, so drafts stay on this machine until you run \`stephook link\``,
      );
    } catch (error) {
      add('fail', (error as Error).message);
    }
  }

  const linked = configPath
    ? await loadProject(ctx.cwd).then(
        (project) => project.config.siteKey,
        () => undefined,
      )
    : undefined;
  let inSource: Awaited<ReturnType<typeof siteKeysInSource>> = [];
  if (!configPath && !(await isInRepository(root))) {
    // Nothing marks where a project starts or ends: in a home folder, a search would read all of it.
    add(
      'warn',
      "Not in a project, so your source was not checked for site keys: run this from your site's folder",
    );
  } else {
    try {
      inSource = await siteKeysInSource(root);
    } catch (error) {
      add('warn', `Could not check your source for site keys: ${scanFailure(error, root)}`);
    }
  }
  for (const { key, file: where, line } of inSource) {
    if (!isSiteKey(key)) {
      add(
        'warn',
        `${where}:${line} has "${key}" for a site key: run \`stephook link\` and copy yours`,
      );
    } else if (linked !== undefined && key !== linked) {
      add('warn', `${where}:${line} uses site key ${key}, not the linked ${linked}`);
    }
  }

  const cred = await credential(ctx).catch(() => undefined);
  const at = origin(ctx) === DEFAULT_ORIGIN ? '' : ` at ${origin(ctx)}`;
  add(
    cred ? 'ok' : 'warn',
    cred
      ? `Signed in${at} with ${cred.from === 'env' ? 'STEPHOOK_TOKEN' : '`stephook login`'}`
      : 'Not signed in: `stephook login`, or STEPHOOK_TOKEN in CI',
  );

  const project = await loadProject(ctx.cwd).catch(() => ({ root, config: {} }));
  let found: Awaited<ReturnType<typeof projectBundle>>;
  try {
    found = await projectBundle(ctx, project);
    if (!found) {
      add(
        'warn',
        linked === undefined
          ? 'No drafts yet: ask your coding agent for one, or run `stephook drafts save`'
          : 'Nothing is pulled: run `stephook pull`',
      );
    }
  } catch (error) {
    add('fail', (error as Error).message);
  }
  if (found) {
    const shown =
      found.from === 'old' ? relative(ctx.cwd, found.file) : `The project's folder on this machine`;
    try {
      const raw = JSON.parse(await readFile(found.file, 'utf8')) as Record<string, unknown>;
      const result = validateBundle({
        ...(asLocalBundle(raw) as object),
        configHash: '0'.repeat(64),
      });
      const journeys = Array.isArray(raw.journeys) ? raw.journeys.length : 0;
      const what =
        found.from === 'drafts'
          ? 'your local drafts'
          : raw.draft === true
            ? 'the draft you pulled'
            : `version ${String(raw.version)}`;
      add(
        result.ok ? 'ok' : 'fail',
        result.ok
          ? `${shown} holds ${what}, ${journeys} journey${journeys === 1 ? '' : 's'}`
          : `${shown} holds something that is not valid: run \`stephook check\` for details`,
      );
      if (found.from === 'old') {
        add(
          'warn',
          `${shown} is from an earlier CLI: run \`stephook pull\` to move it out of here`,
        );
      }
      if (result.ok) {
        const shadowed = shadowedStarts(result.bundle, prefix);
        if (shadowed.length > 0) {
          add(
            'warn',
            `Briefs are served under ${prefix}, which holds the start page of ${shadowed.map((id) => `"${id}"`).join(', ')}: change the brief prefix or the start page`,
          );
        }
      }
    } catch {
      add('fail', `${shown} holds a file that is not JSON: run \`stephook pull\` again`);
    }
  }
  add(
    'ok',
    `Drafts and pulled files are kept in ${placeOf(ctx, project).dir.replace(homedir(), '~')}`,
  );

  const playwright =
    (await versionOf(root, '@playwright/test')) ?? (await versionOf(root, 'playwright'));
  add(
    playwright ? 'ok' : 'warn',
    playwright
      ? `Playwright ${playwright}, for \`stephook try\` and tests with @stephook/sdk/testing`
      : 'Playwright is not installed: needed for `stephook try` and tests with @stephook/sdk/testing',
  );

  if (pageUrl) {
    const robotsUrl = new URL('/robots.txt', pageUrl);
    // Without the query, which can hold a token.
    const page = `${pageUrl.origin}${pageUrl.pathname}`;
    try {
      const response = await ctx.fetch(robotsUrl);
      if (response.status >= 400) {
        add('ok', `${robotsUrl.host} has no robots.txt, so nothing blocks ${prefix}`);
      } else if (robotsBlocks(await response.text(), `${prefix}/a-brief`)) {
        add(
          'warn',
          `${robotsUrl.host}'s robots.txt blocks ${prefix}, so agents that follow it won't read your briefs`,
        );
      } else {
        add('ok', `${robotsUrl.host}'s robots.txt lets agents read ${prefix}`);
      }
    } catch (error) {
      add('warn', `Could not read ${robotsUrl.href}: ${(error as Error).message}`);
    }
    try {
      const response = await ctx.fetch(pageUrl);
      // Only the headers are needed.
      await response.body?.cancel();
      const policy = response.headers.get('content-security-policy');
      const blocked = policy === null ? undefined : cspBlocks(policy);
      if (!response.ok) {
        // An error page, or a bot check, has a policy of its own.
        add(
          'warn',
          `Could not check the Content-Security-Policy: ${page} answered ${response.status}`,
        );
      } else if (policy === null || policy.trim() === '') {
        add('ok', `${pageUrl.host} sends no Content-Security-Policy header`);
      } else if (blocked) {
        add(
          'warn',
          `${pageUrl.host}'s Content-Security-Policy leaves ${blocked.missing.join(' and ')} out of ${blocked.directives.join(' and ')}, so ${blocked.missing.map((host) => CSP_ORIGINS[host]).join(' and ')}`,
        );
      } else {
        add('ok', `${pageUrl.host}'s Content-Security-Policy lets the page connect to StepHook`);
      }
    } catch (error) {
      add('warn', `Could not read ${page}: ${(error as Error).message}`);
    }
  }

  const { fail: failed, warn: warned } = count;
  if (json) {
    ctx.report?.(checks);
    return failed ? 1 : 0;
  }
  ctx.out('');
  ctx.out(
    p.dim(
      failed
        ? `${failed} failed, ${warned} still to set up. Safe to paste into an issue: no token is shown.`
        : warned
          ? `Nothing is broken; ${warned} ${warned === 1 ? 'thing' : 'things'} still to set up. Safe to paste into an issue: no token is shown.`
          : 'All set. Safe to paste into an issue: no token is shown.',
    ),
  );
  return failed ? 1 : 0;
}
