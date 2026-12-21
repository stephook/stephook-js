import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { findConfig } from '../config';
import { choose, CliError, type Context } from '../context';
import { mark, style } from '../style';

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
  ['vite', 'Vite', 'your entry file, such as src/main.ts'],
];

/** Where a framework's brief route goes, and the line it exports, for the frameworks the docs show. */
const BRIEF_ROUTES: Record<string, [file: string, line: string]> = {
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
};

export function briefRoute(name: string): { file: string; line: string } | undefined {
  const route = BRIEF_ROUTES[name];
  return route ? { file: route[0], line: route[1] } : undefined;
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
// Journeys are not written here: your product team builds them in the StepHook dashboard.
export default {};
`;

/**
 * Sets a project up: installs the SDK, writes `stephook.config.ts` if there is none, and prints the
 * lines that start the SDK. Writes no journey file.
 */
export async function init(ctx: Context): Promise<void> {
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
      ctx.out(`${mark.ok()} ${SDK} is already in package.json.`);
    } else {
      const pm = packageManager(root);
      ctx.out(style.dim(`Installing ${SDK} with ${pm.name}…`));
      const code = await ctx.exec(pm.name, [...pm.add, SDK], root);
      if (code !== 0) throw new CliError(`${pm.name} could not install ${SDK}.`);
      ctx.out(`${mark.ok()} Installed ${SDK}.`);
    }
  }

  const existing = findConfig(root);
  if (existing) {
    ctx.out(`${mark.kept()} ${relative(root, existing) || existing}`);
  } else {
    await writeFile(join(root, 'stephook.config.ts'), CONFIG);
    ctx.out(`${mark.created()} stephook.config.ts (${Buffer.byteLength(CONFIG)} bytes)`);
  }

  ctx.out('');
  if (pkg) {
    const found = framework(pkg) ?? (await pickFramework(ctx));
    ctx.out(
      `${style.bold('Start the SDK')} in ${found ? `${found.where} (${found.name})` : 'the code every page runs'}:`,
    );
    ctx.out('');
    ctx.out(style.code(`  import { stephook } from '${SDK}/browser';`));
    ctx.out(style.code("  stephook.init({ siteKey: 'YOUR_SITE_KEY' });"));
    const route = found && briefRoute(found.name);
    ctx.out('');
    if (route) {
      ctx.out(`${style.bold('Serve your briefs')} from ${route.file}:`);
      ctx.out('');
      ctx.out(style.code(`  import { brief } from '${SDK}/server';`));
      ctx.out(style.code(`  ${route.line.replace('SITE_KEY', "'YOUR_SITE_KEY'")}`));
    } else {
      ctx.out(
        `${style.bold('Serve your briefs')} from a server route with brief() from ${SDK}/server.`,
      );
    }
  } else {
    ctx.out('No package.json here, so add the script tag to every page instead:');
    ctx.out('');
    ctx.out(`  <script src="https://cdn.jsdelivr.net/npm/${SDK}@VERSION/dist/browser.global.js"`);
    ctx.out(
      '    integrity="sha384-HASH" crossorigin="anonymous" data-site-key="YOUR_SITE_KEY"></script>',
    );
    ctx.out('');
    ctx.out('Pin VERSION and add its SRI hash: https://docs.stephook.com/get-started/install/');
  }
  ctx.out('');
  ctx.out(style.heading('Next'));
  ctx.out(`  ${style.code('npx stephook login   ')}   get a free site key`);
  ctx.out(`  ${style.code('npx stephook link    ')}   write it into stephook.config.ts`);
  ctx.out(
    `  ${style.code('npx stephook register')}   tell StepHook which data-stephook-key markers you have`,
  );
}

/**
 * When `package.json` names no framework the docs cover, a person at a terminal picks one, so the
 * lines below fit their project. Nothing is asked anywhere else: a script or an agent gets the
 * general lines.
 */
async function pickFramework(ctx: Context): Promise<{ name: string; where: string } | undefined> {
  if (!ctx.interactive || !ctx.prompts) return undefined;
  const picked = await choose(ctx, 'Which framework does this site use?', [
    ...FRAMEWORKS.map(([, name, where]) => ({ value: name, name, description: where })),
    { value: '', name: 'Something else', description: 'the code every page runs' },
  ]);
  const found = FRAMEWORKS.find(([, name]) => name === picked);
  return found ? { name: found[1], where: found[2] } : undefined;
}
