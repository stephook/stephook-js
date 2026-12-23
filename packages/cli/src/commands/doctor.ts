import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { validateBundle } from '@stephook/protocol/validate';
import { credential, DEFAULT_ORIGIN, origin } from '../api';
import { findConfig, isSiteKey, loadProject } from '../config';
import { DEFAULT_BRIEF_PREFIX, shadowedStarts } from '../briefs';
import { CliError, type Context } from '../context';
import { MARK, paint } from '../ui';
import { siteKeysInSource } from '../markers/scan';
import { deadline, when } from '../unclaimed';
import { asLocalBundle } from './dev';
import { BUNDLE_FILE, PULL_DIR } from './pull';

type Status = 'ok' | 'warn' | 'fail';

async function versionOf(root: string, name: string): Promise<string | undefined> {
  // Look in this folder and each one above, as Node does.
  let dir = root;
  for (;;) {
    const path = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(path)) {
      try {
        return (JSON.parse(await readFile(path, 'utf8')) as { version?: string }).version;
      } catch {
        return undefined;
      }
    }
    const parent = join(dir, '..');
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Whether robots.txt keeps every crawler out of `path`: the rules of the `*` group, where the longest
 * matching rule wins and `Allow` wins a tie, as RFC 9309 has it.
 */
export function robotsBlocks(robots: string, path: string): boolean {
  let inStar = false;
  let lastWasAgent = false;
  const rules: { allow: boolean; prefix: string }[] = [];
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
    rules.push({ allow: field === 'allow', prefix: value.replace(/\*$/, '').replace(/\$$/, '') });
  }
  let best: { allow: boolean; prefix: string } | undefined;
  for (const rule of rules) {
    if (!path.startsWith(rule.prefix)) continue;
    if (
      !best ||
      rule.prefix.length > best.prefix.length ||
      (rule.prefix.length === best.prefix.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best !== undefined && !best.allow;
}

/**
 * What is set up and what isn't, for a person or an issue report. Reads only. It makes no request
 * to StepHook; with `url`, it reads that site's robots.txt.
 */
export async function doctor(ctx: Context, version: string, url?: string): Promise<number> {
  const lines: [Status, string][] = [];
  const add = (status: Status, text: string) => lines.push([status, text]);

  const major = Number(process.versions.node.split('.')[0]);
  add(major >= 22 ? 'ok' : 'fail', `Node ${process.versions.node}, stephook ${version}`);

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
          : `${where} has no site key: run \`stephook link\``,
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
  for (const { key, file: where, line } of await siteKeysInSource(root).catch(() => [])) {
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
  if (cred?.from === 'setup') {
    add(
      'warn',
      cred.expiresAt.getTime() > Date.now()
        ? `The site${at} is not claimed: run \`stephook claim\` by ${deadline(cred.expiresAt)}, or it is deleted`
        : `The site${at} was to be claimed by ${when(cred.expiresAt)}: run \`stephook whoami\` to see what happened`,
    );
  } else {
    add(
      cred ? 'ok' : 'warn',
      cred
        ? `Signed in${at} with ${cred.from === 'env' ? 'STEPHOOK_TOKEN' : '`stephook login`'}`
        : 'Not signed in: `stephook login`, or STEPHOOK_TOKEN in CI',
    );
  }

  const file = join(root, PULL_DIR, BUNDLE_FILE);
  const shown = relative(ctx.cwd, file);
  if (!existsSync(file)) {
    add('warn', `No ${shown}: run \`stephook pull\``);
  } else {
    try {
      const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
      const result = validateBundle({
        ...(asLocalBundle(raw) as object),
        configHash: '0'.repeat(64),
      });
      const journeys = Array.isArray(raw.journeys) ? raw.journeys.length : 0;
      const what = raw.draft === true ? 'the draft' : `version ${String(raw.version)}`;
      add(
        result.ok ? 'ok' : 'fail',
        result.ok
          ? `${shown} holds ${what}, ${journeys} journey${journeys === 1 ? '' : 's'}`
          : `${shown} is not valid: run \`stephook check\` for details`,
      );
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
      add('fail', `${shown} is not JSON: run \`stephook pull\` again`);
    }
  }

  const playwright =
    (await versionOf(root, '@playwright/test')) ?? (await versionOf(root, 'playwright'));
  add(
    playwright ? 'ok' : 'warn',
    playwright
      ? `Playwright ${playwright}, for tests with @stephook/sdk/testing`
      : 'Playwright is not installed: needed only for tests with @stephook/sdk/testing',
  );

  if (url !== undefined) {
    let robotsUrl: URL;
    try {
      robotsUrl = new URL('/robots.txt', url);
      if (robotsUrl.protocol !== 'https:' && robotsUrl.protocol !== 'http:') throw new Error();
    } catch {
      throw new CliError('--url is the address of your site, such as https://shop.example.', 2);
    }
    try {
      const response = await ctx.fetch(robotsUrl);
      if (response.status >= 400) {
        add('ok', `${robotsUrl.host} has no robots.txt, so nothing blocks ${prefix}`);
      } else if (robotsBlocks(await response.text(), `${prefix}/`)) {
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
  }

  const p = paint(ctx);
  const marks: Record<Status, string> = {
    ok: p.green(MARK.ok),
    warn: p.yellow(MARK.warn),
    fail: p.red(MARK.fail),
  };
  // Backticks mark a command to run: shown in colour, and kept as they are without it.
  const commands = (text: string) =>
    ctx.color ? text.replace(/`([^`]+)`/g, (_, command: string) => p.cyan(command)) : text;
  for (const [status, text] of lines) ctx.out(`${marks[status]} ${commands(text)}`);
  const failed = lines.filter(([status]) => status === 'fail').length;
  const warned = lines.filter(([status]) => status === 'warn').length;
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
