import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'tsdown';
import { describe, expect, it } from 'vitest';
import { sdkRelease } from '../src/sdk-release';
import { FakeStepHook, harness, ORIGIN } from './fake';

describe('stephook init', () => {
  it('installs the SDK with the project’s package manager and writes the config', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(
      join(h.cwd, 'package.json'),
      JSON.stringify({ devDependencies: { vite: '7' } }),
    );
    await writeFile(join(h.cwd, 'pnpm-lock.yaml'), '');
    const result = await h.run('init');
    expect(result.code).toBe(0);
    expect(h.executed).toEqual([{ command: 'pnpm', args: ['add', '@stephook/sdk'], cwd: h.cwd }]);
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain(
      'export default {};',
    );
    expect(result.out).toContain('Start the SDK (Vite)\nIn your entry file, such as src/main.ts:');
    expect(result.out).toContain("import { stephook } from '@stephook/sdk/browser';");
    expect(result.out).toContain('with brief() from @stephook/sdk/server');
    expect(result.out).toContain('This step can wait');
  });

  it('prints the exact script tag without a package.json, pinned as the quickstart pins it', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('init');
    expect(result.out).toContain(`@stephook/sdk@${sdkRelease.version}/dist/browser.global.js`);
    expect(result.out).toContain(`integrity="${sdkRelease.integrity}"`);
    expect(result.out).toContain('for the CLI only');
    expect(result.out).not.toMatch(/VERSION|HASH|get-started/);
    const quickstart = await readFile(
      new URL('../../../apps/docs/src/content/docs/get-started/script-tag.md', import.meta.url),
      'utf8',
    );
    expect(quickstart).toContain(`@stephook/sdk@${sdkRelease.version}/`);
    expect(quickstart).toContain(sdkRelease.integrity);
  });

  it("prints the brief route for the framework's own routes", async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(join(h.cwd, 'package.json'), JSON.stringify({ dependencies: { next: '16' } }));
    const result = await h.run('init');
    expect(result.out).toContain('Serve your briefs from app/steps/[slug]/route.ts:');
    expect(result.out).toContain("import { brief } from '@stephook/sdk/server';");
    expect(result.out).toContain(
      "export const GET = (request: Request) => brief(request, { siteKey: 'YOUR_SITE_KEY' });",
    );
  });

  it('keeps an existing config and an installed SDK', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(
      join(h.cwd, 'package.json'),
      JSON.stringify({ dependencies: { '@stephook/sdk': '0.1.0' } }),
    );
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const result = await h.run('init');
    expect(h.executed).toEqual([]);
    expect(result.out).toContain('Kept stephook.config.ts');
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_abc');
  });

  it('prints the script tag where there is no package.json', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('init');
    expect(h.executed).toEqual([]);
    expect(result.out).toContain('dist/browser.global.js');
  });
});

describe('stephook.config.ts', () => {
  // Vitest imports the config through its own loader, so this runs the built CLI under plain Node.
  it(
    'loads with no warning, whatever package.json says of module types',
    { timeout: 60_000 },
    async () => {
      const out = await mkdtemp(join(tmpdir(), 'stephook-build-'));
      await build({
        config: fileURLToPath(new URL('../tsdown.config.ts', import.meta.url)),
        entry: { cli: fileURLToPath(new URL('../src/cli.ts', import.meta.url)) },
        outDir: out,
        logLevel: 'silent',
      });
      const cases: [pkg: Record<string, string>, file: string, source: string][] = [
        [
          {},
          'stephook.config.ts',
          "const siteKey: string = 'us1_abc';\nexport default { siteKey };\n",
        ],
        [
          { type: 'commonjs' },
          'stephook.config.ts',
          "const siteKey: string = 'us1_abc';\nexport default { siteKey };\n",
        ],
        [{ type: 'module' }, 'stephook.config.ts', "export default { siteKey: 'us1_abc' };\n"],
        [{}, 'stephook.config.js', "export default { siteKey: 'us1_abc' };\n"],
      ];
      for (const [pkg, file, source] of cases) {
        const project = await mkdtemp(join(tmpdir(), 'stephook-types-'));
        await writeFile(join(project, 'package.json'), JSON.stringify(pkg));
        await writeFile(join(project, file), source);
        const result = spawnSync(process.execPath, [join(out, 'cli.js'), 'doctor'], {
          cwd: project,
          encoding: 'utf8',
          env: { ...process.env, XDG_CONFIG_HOME: project, STEPHOOK_TOKEN: '' },
        });
        expect(result.stdout, `${JSON.stringify(pkg)} ${file}`).toContain(
          `${file} links site key us1_abc`,
        );
        expect(result.stderr, `${JSON.stringify(pkg)} ${file}`).not.toMatch(/warning/i);
      }
    },
  );
});

describe('stephook doctor', () => {
  it('says what is missing without failing', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('doctor');
    expect(result.code).toBe(0);
    expect(result.out).toContain('▲ No stephook.config.ts');
    expect(result.out).toContain('▲ Not signed in');
    expect(result.out).toContain('▲ No .stephook/bundle.json');
  });

  it('reports a linked, signed-in project with a pulled file, and fails on a broken file', async () => {
    const h = await harness(new FakeStepHook());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    await mkdir(join(h.cwd, '.stephook'));
    const file = join(h.cwd, '.stephook/bundle.json');
    await writeFile(
      file,
      JSON.stringify({
        site: 'us1_abc',
        environment: 'production',
        version: 0,
        configHash: 'h',
        draft: true,
        killed: { site: false, journeys: [] },
        journeys: [],
        catalogs: [],
        briefs: [],
        settings: { journeys: {} },
      }),
    );
    const ok = await h.run('doctor');
    expect(ok.out).toContain('✔ stephook.config.ts links site key us1_abc');
    expect(ok.out).toContain('✔ Signed in with `stephook login`');
    expect(ok.out).toContain('✔ .stephook/bundle.json holds the draft, 0 journeys');
    expect(ok.out).not.toContain('shu_user');
    await writeFile(file, '{');
    const broken = await h.run('doctor');
    expect(broken.code).toBe(1);
    expect(broken.out).toContain('✖ .stephook/bundle.json is not JSON');
  });

  it('warns about a placeholder site key and a key other than the linked one in the source', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    await mkdir(join(h.cwd, 'src'));
    await writeFile(join(h.cwd, 'src/main.ts'), "stephook.init({ siteKey: 'YOUR_SITE_KEY' });\n");
    await writeFile(
      join(h.cwd, 'index.html'),
      '<script src="x.js"\n  data-site-key="us1_other"></script>\n',
    );
    const result = await h.run('doctor');
    expect(result.code).toBe(0);
    expect(result.out).toContain('▲ src/main.ts:1 has "YOUR_SITE_KEY" for a site key');
    expect(result.out).toContain('▲ index.html:2 uses site key us1_other, not the linked us1_abc');
    expect(result.out).toContain('Nothing is broken;');
  });
});
