import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { findConfig } from '../config';
import { CliError, type Context } from '../context';
import { uncommitted } from '../git';
import { clean, fileLine, paint, spinner } from '../ui';
import { sdkRelease } from '../sdk-release';

export const SDK = '@stephook/sdk';

/** How many uncommitted files a stopped `init` names. */
const SHOWN = 5;

/** The package manager a project uses, from its lockfile. npm when there is none. */
export function packageManager(root: string): { name: string; add: string[] } {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return { name: 'pnpm', add: ['add'] };
  if (existsSync(join(root, 'yarn.lock'))) return { name: 'yarn', add: ['add'] };
  if (existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))) {
    return { name: 'bun', add: ['add'] };
  }
  return { name: 'npm', add: ['install'] };
}

/** Where a page's code starts, for the frameworks the docs cover. */
const FRAMEWORKS: [dependency: string, name: string, where: string][] = [
  ['next', 'Next.js', "a client component in your root layout ('use client'), in a useEffect"],
  ['nuxt', 'Nuxt', 'a client-only plugin (plugins/stephook.client.ts)'],
  ['@sveltejs/kit', 'SvelteKit', 'onMount in your root +layout.svelte'],
  ['astro', 'Astro', 'a <script> in your base layout'],
  ['@remix-run/react', 'Remix', 'a useEffect in app/root.tsx'],
  ['@react-router/dev', 'React Router', 'a useEffect in app/root.tsx'],
  ['vite', 'Vite', 'your entry file, such as src/main.ts'],
];

export function framework(
  pkg: Record<string, unknown>,
): { name: string; where: string } | undefined {
  const deps = {
    ...(pkg.dependencies as Record<string, string> | undefined),
    ...(pkg.devDependencies as Record<string, string> | undefined),
  };
  const found = FRAMEWORKS.find(([dependency]) => dependency in deps);
  return found ? { name: found[1], where: found[2] } : undefined;
}

const CONFIG = `// StepHook's settings for this repository. \`stephook link\` adds your site key.
// Journeys are not written here. They live in StepHook, or in local drafts outside this repository.
export default {} as { siteKey?: string };
`;

export interface InitOptions {
  /** Go on with uncommitted changes, or with no repository. */
  allowDirty?: boolean | undefined;
}

/** Stops unless everything is committed, so that the developer's diff shows only the setup. */
async function requireCleanTree(root: string): Promise<void> {
  const changed = await uncommitted(root);
  const goOn = 'To go on anyway, run `stephook init --allow-dirty`.';
  if (!changed) {
    throw new CliError(
      `This folder is not in a git repository, so you could not see or undo what the setup changes. Nothing was changed. Run \`git init\` and commit your files first. ${goOn}`,
      1,
      'no_repository',
    );
  }
  if (changed.length === 0) return;
  const more = changed.length - SHOWN;
  throw new CliError(
    [
      `This repository has uncommitted changes, so your diff would mix them with what the setup changes. Nothing was changed. Commit or stash them first. ${goOn}`,
      ...changed.slice(0, SHOWN).map((path) => clean(path)),
      ...(more > 0 ? [`and ${more} more`] : []),
    ].join('\n'),
    1,
    'uncommitted_changes',
  );
}

/**
 * Sets a project up: installs the SDK, writes `stephook.config.ts` if there is none, and prints the
 * lines that start the SDK. Writes no journey file.
 */
export async function init(ctx: Context, options: InitOptions = {}): Promise<void> {
  const p = paint(ctx);
  const root = ctx.cwd;
  const pkgPath = join(root, 'package.json');
  let pkg: Record<string, unknown> | undefined;
  if (existsSync(pkgPath)) {
    try {
      pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as Record<string, unknown>;
    } catch {
      throw new CliError('package.json is not valid JSON.');
    }
  }

  const isInstalled =
    SDK in { ...(pkg?.dependencies as object), ...(pkg?.devDependencies as object) };
  const existing = findConfig(root);
  const changesNothing = existing && (isInstalled || !pkg);
  if (!changesNothing && !options.allowDirty) await requireCleanTree(root);

  if (pkg) {
    if (isInstalled) {
      ctx.out(`${p.green('✔')} ${SDK} is already in package.json`);
    } else {
      const pm = packageManager(root);
      // With a person watching, the package manager's own output is held back behind a spinner
      // and shown only if it fails. In CI it prints as it goes, as it always has.
      const capture = ctx.live !== undefined;
      const spin = spinner(ctx, `Installing ${SDK} with ${pm.name}…`);
      const { code, output } = await ctx.exec(pm.name, [...pm.add, SDK], root, { capture });
      if (code !== 0) {
        spin.stop();
        if (capture && output.trim()) ctx.err(output.trimEnd());
        throw new CliError(`${pm.name} could not install ${SDK}.`);
      }
      spin.succeed(`Installed ${SDK} with ${pm.name}`);
    }
  }

  if (existing) {
    ctx.out(`${p.green('✔')} Kept ${relative(root, existing) || existing}`);
  } else {
    await writeFile(join(root, 'stephook.config.ts'), CONFIG);
    ctx.out(fileLine(ctx, 'CREATE', 'stephook.config.ts', Buffer.byteLength(CONFIG)));
  }

  const code = (line: string) => `  ${p.cyan(line)}`;
  ctx.out('');
  if (pkg) {
    const found = framework(pkg);
    if (found) {
      ctx.out(p.bold(`Start the SDK (${found.name})`));
      ctx.out(p.dim(`In ${found.where}:`));
    } else {
      ctx.out(p.bold('Start the SDK in the code every page runs:'));
    }
    ctx.out('');
    ctx.out(code(`import { stephook } from '${SDK}/browser';`));
    ctx.out(code("import config from './stephook.config';"));
    ctx.out(code('stephook.init({ siteKey: config.siteKey });'));
    ctx.out('');
    ctx.out(
      p.dim(
        `Write the path from that file to ${existing ? relative(root, existing) || existing : 'stephook.config.ts'}. With no site key yet, the SDK runs your local drafts on localhost and does nothing anywhere else.`,
      ),
    );
  } else {
    ctx.out(p.bold('No package.json here, so add the script tag to every page instead:'));
    ctx.out('');
    ctx.out(
      code(
        `<script src="https://cdn.jsdelivr.net/npm/${SDK}@${sdkRelease.version}/dist/browser.global.js"`,
      ),
    );
    ctx.out(code(`  integrity="${sdkRelease.integrity}"`));
    ctx.out(code('  crossorigin="anonymous" data-site-key="YOUR_SITE_KEY"></script>'));
    ctx.out('');
    ctx.out(
      p.dim(
        `With no site key yet, leave data-site-key out. stephook.config.ts is for the CLI only (link, register, pull); the page never reads it. See ${p.underline('https://docs.stephook.com/cli/init/')}`,
      ),
    );
  }
  ctx.out('');
  ctx.out(p.bold('Next steps:'));
  const steps: [string, string][] = [
    ['npx stephook guide', 'the steps for your coding agent: ask it to run this and follow it'],
    ['npx stephook dev', 'let your page on localhost run the drafts it saves'],
    ['npx stephook link', 'when your product team is ready: upload them to your site'],
  ];
  steps.forEach(([command, what], index) =>
    ctx.out(`  ${p.dim(`${index + 1}.`)} ${p.cyan(command.padEnd(22))} ${p.dim(what)}`),
  );
  ctx.out(p.dim('\nNone of it needs an account until `stephook link`.'));
}
