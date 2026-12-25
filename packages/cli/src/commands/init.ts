import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { findConfig } from '../config';
import { CliError, type Context } from '../context';
import { fileLine, paint, spinner } from '../ui';
import { sdkRelease } from '../sdk-release';

export const SDK = '@stephook/sdk';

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

/**
 * Where a framework's brief route goes, the line it exports, and what else it needs, for the
 * frameworks the docs show.
 */
const BRIEF_ROUTES: Record<string, [file: string, line: string, also?: string]> = {
  'Next.js': [
    'app/steps/[slug]/route.ts',
    'export const GET = (request: Request) => brief(request, { siteKey: SITE_KEY });',
  ],
  Astro: [
    'src/pages/steps/[slug].ts',
    'export const GET = ({ request }: { request: Request }) => brief(request, { siteKey: SITE_KEY });',
  ],
  SvelteKit: [
    'src/routes/steps/[slug]/+server.ts',
    'export const GET = ({ request }: { request: Request }) => brief(request, { siteKey: SITE_KEY });',
  ],
  Remix: [
    'app/routes/steps.$slug.ts',
    'export const loader = ({ request }: { request: Request }) => brief(request, { siteKey: SITE_KEY });',
  ],
  'React Router': [
    'app/routes/steps.$slug.ts',
    'export const loader = ({ request }: { request: Request }) => brief(request, { siteKey: SITE_KEY });',
    "Unless app/routes.ts uses flatRoutes(), list it there: route('steps/:slug', 'routes/steps.$slug.ts')",
  ],
};

export function briefRoute(
  name: string,
): { file: string; line: string; also: string | undefined } | undefined {
  const route = BRIEF_ROUTES[name];
  return route ? { file: route[0], line: route[1], also: route[2] } : undefined;
}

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

/**
 * Sets a project up: installs the SDK, writes `stephook.config.ts` if there is none, and prints the
 * lines that start the SDK. Writes no journey file.
 */
export async function init(ctx: Context): Promise<void> {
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

  if (pkg) {
    const installed = { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) };
    if (SDK in installed) {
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

  const existing = findConfig(root);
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
    const route = found && briefRoute(found.name);
    ctx.out('');
    if (route) {
      ctx.out(p.bold(`Serve your briefs from ${route.file}:`));
      ctx.out('');
      ctx.out(code(`import { brief } from '${SDK}/server';`));
      ctx.out(code(route.line.replace('SITE_KEY', "'YOUR_SITE_KEY'")));
      if (route.also) {
        ctx.out('');
        ctx.out(p.dim(route.also));
      }
    } else {
      ctx.out(p.bold('Briefs, when your product team writes one, need a server route.'));
      ctx.out(
        p.dim(
          `A site with only static files can serve them from an edge function with brief() from ${SDK}/server. This step can wait: ${p.underline('https://docs.stephook.com/cli/init/')}`,
        ),
      );
    }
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
