import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'tsdown';
import { describe, expect, it } from 'vitest';
import { sdkRelease } from '../src/sdk-release';
import { FakeStepHook, harness, ORIGIN } from './fake';

/** Runs git in a folder, as a person with a name, whatever this machine is set to. */
function git(cwd: string, ...args: string[]) {
  const { status, stderr } = spawnSync(
    'git',
    ['-c', 'user.name=Dev', '-c', 'user.email=dev@example.com', ...args],
    { cwd, encoding: 'utf8' },
  );
  expect(status, stderr).toBe(0);
}

/** Makes the folder a repository with everything in it committed. */
function commitAll(cwd: string) {
  git(cwd, 'init', '-q');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'Start', '--allow-empty', '--no-gpg-sign');
}

describe('stephook init', () => {
  it('installs the SDK with the project’s package manager and writes the config', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(
      join(h.cwd, 'package.json'),
      JSON.stringify({ devDependencies: { vite: '7' } }),
    );
    await writeFile(join(h.cwd, 'pnpm-lock.yaml'), '');
    commitAll(h.cwd);
    const result = await h.run('init');
    expect(result.code).toBe(0);
    expect(h.executed).toEqual([{ command: 'pnpm', args: ['add', '@stephook/sdk'], cwd: h.cwd }]);
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain(
      'export default {} as { siteKey?: string };',
    );
    expect(result.out).toContain('Start the SDK (Vite)\nIn your entry file, such as src/main.ts:');
    expect(result.out).toContain("import { stephook } from '@stephook/sdk/browser';");
    expect(result.out).toContain('stephook.init({ siteKey: config.siteKey });');
    expect(result.out).toContain('npx stephook guide');
  });

  it('prints the exact script tag without a package.json, pinned as the quickstart pins it', async () => {
    const h = await harness(new FakeStepHook());
    commitAll(h.cwd);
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

  it('recognises React Router 7', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(
      join(h.cwd, 'package.json'),
      JSON.stringify({ dependencies: { '@react-router/dev': '7.9.0', 'react-router': '7.9.0' } }),
    );
    commitAll(h.cwd);
    const result = await h.run('init');
    expect(result.out).toContain('Start the SDK (React Router)');
    expect(result.out).toContain('In a useEffect in app/root.tsx:');
  });

  it('keeps an existing config and an installed SDK', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(
      join(h.cwd, 'package.json'),
      JSON.stringify({ dependencies: { '@stephook/sdk': '0.1.0' } }),
    );
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    commitAll(h.cwd);
    const result = await h.run('init');
    expect(h.executed).toEqual([]);
    expect(result.out).toContain('Kept stephook.config.ts');
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_abc');
  });

  it('prints the script tag where there is no package.json', async () => {
    const h = await harness(new FakeStepHook());
    commitAll(h.cwd);
    const result = await h.run('init');
    expect(h.executed).toEqual([]);
    expect(result.out).toContain('dist/browser.global.js');
  });

  describe('when the work so far is not committed', () => {
    const app = async () => {
      const h = await harness(new FakeStepHook());
      await writeFile(join(h.cwd, 'package.json'), '{}');
      return h;
    };
    const isUntouched = (h: Awaited<ReturnType<typeof app>>) => {
      expect(h.executed).toEqual([]);
      expect(existsSync(join(h.cwd, 'stephook.config.ts'))).toBe(false);
    };

    it('stops before it changes anything, and names the files', async () => {
      const h = await app();
      commitAll(h.cwd);
      await writeFile(join(h.cwd, 'package.json'), '{ "name": "garage" }');
      for (const n of [1, 2, 3, 4, 5, 6]) await writeFile(join(h.cwd, `new-${n}.ts`), '');
      const result = await h.run('init');
      expect(result.code).toBe(1);
      expect(result.err).toContain('uncommitted changes');
      expect(result.err).toContain('Commit or stash them first');
      expect(result.err).toContain('--allow-dirty');
      expect(result.err).toContain('  package.json\n  new-1.ts');
      expect(result.err).toContain('and 2 more');
      isUntouched(h);
    });

    it('stops for a change elsewhere in the repository', async () => {
      const h = await app();
      commitAll(h.cwd);
      await writeFile(join(h.cwd, 'other.ts'), '');
      await mkdir(join(h.cwd, 'site'));
      h.ctx.cwd = join(h.cwd, 'site');
      const result = await h.run('init');
      expect(result.code).toBe(1);
      expect(result.err).toContain('other.ts');
      isUntouched(h);
    });

    it('stops where there is no repository', async () => {
      const h = await app();
      const result = await h.run('init');
      expect(result.code).toBe(1);
      expect(result.err).toContain('not in a git repository');
      expect(result.err).toContain('git init');
      isUntouched(h);
    });

    it('goes on with --allow-dirty', async () => {
      const h = await app();
      expect((await h.run('init', '--allow-dirty')).code).toBe(0);
      expect(h.executed).toHaveLength(1);
      expect(existsSync(join(h.cwd, 'stephook.config.ts'))).toBe(true);
    });

    it('does not look when everything is set up already', async () => {
      const h = await harness(new FakeStepHook());
      await writeFile(
        join(h.cwd, 'package.json'),
        JSON.stringify({ dependencies: { '@stephook/sdk': '0.14.0' } }),
      );
      await writeFile(join(h.cwd, 'stephook.config.ts'), 'export default {};\n');
      const result = await h.run('init');
      expect(result.code).toBe(0);
      expect(result.out).toContain('Kept stephook.config.ts');
    });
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
      // A reader that has gone, as `head` goes once it has its lines, is no failure.
      const piped = spawn(process.execPath, [join(out, 'cli.js'), '--help']);
      piped.stdout.destroy();
      let stderr = '';
      piped.stderr.setEncoding('utf8').on('data', (text: string) => (stderr += text));
      const [code] = await once(piped, 'close');
      expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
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
    expect(result.out).toContain('▲ No drafts yet');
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
        settings: { journeys: {} },
      }),
    );
    const ok = await h.run('doctor');
    expect(ok.out).toContain('✔ stephook.config.ts links site key us1_abc');
    expect(ok.out).toContain('✔ Signed in with `stephook login`');
    expect(ok.out).toContain('✔ .stephook/bundle.json holds the draft you pulled, 0 journeys');
    expect(ok.out).not.toContain('shu_user');
    await writeFile(file, '{');
    const broken = await h.run('doctor');
    expect(broken.code).toBe(1);
    expect(broken.out).toContain('✖ .stephook/bundle.json holds a file that is not JSON');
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

  it('warns about an option that init does not have, such as the whole config', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    await writeFile(
      join(h.cwd, 'main.ts'),
      "import config from './stephook.config';\nstephook.init({ config, debug: true });\n",
    );
    const result = await h.run('doctor');
    expect(result.code).toBe(0);
    expect(result.out).toContain('▲ main.ts:2 gives stephook.init "config", an option it does not');
    expect(result.out).not.toContain('"debug"');
  });

  it('warns where StepHook is started without a site key, and only where that is certain', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const files = {
      'none.ts': 'stephook.init();\n',
      'other.ts': "\nstephook.init({ variables: { phone: () => '1' } });\n",
      'named.ts': 'const options = { debug: true };\nstephook.init(options);\n',
      'given.ts': 'stephook.init({ debug: true, siteKey: config.siteKey });\n',
      'short.ts': 'stephook.init({ siteKey });\n',
      'spread.ts': 'stephook.init({ debug: true, ...config });\n',
      'imported.ts': 'stephook.init(options);\n',
      'own.ts': 'stephook.init({ journeys: [journey] });\n',
    };
    for (const [name, text] of Object.entries(files)) await writeFile(join(h.cwd, name), text);
    const { out } = await h.run('doctor');
    expect(
      [...out.matchAll(/(\S+) starts StepHook without a site key/g)].map((m) => m[1]).sort(),
    ).toEqual(['named.ts:2', 'none.ts:1', 'other.ts:2']);
  });

  it('leaves the files alone outside a project, such as in a home folder, and says so', async () => {
    const h = await harness(new FakeStepHook());
    await mkdir(join(h.cwd, 'other'));
    await writeFile(join(h.cwd, 'other/main.ts'), "stephook.init({ siteKey: 'YOUR_SITE_KEY' });\n");
    const result = await h.run('doctor');
    expect(result.code).toBe(0);
    expect(result.out).toContain('▲ Not in a project, so your source was not checked');
    expect(result.out).not.toContain('YOUR_SITE_KEY');
  });

  it('checks the source of a git repository with no config, past a link to a folder', async () => {
    const h = await harness(new FakeStepHook());
    expect(spawnSync('git', ['init', '-q'], { cwd: h.cwd }).status).toBe(0);
    await mkdir(join(h.cwd, 'src'));
    await symlink('src', join(h.cwd, 'linked'), 'junction');
    await writeFile(join(h.cwd, 'src/main.ts'), "stephook.init({ siteKey: 'YOUR_SITE_KEY' });\n");
    const result = await h.run('doctor');
    expect(result.out).toMatch(/src\/main\.ts:1 has "YOUR_SITE_KEY" for a site key/);
    expect(result.out).not.toContain('Not in a project');
    expect(result.out).not.toContain('Could not check your source');
  });

  // Root, and Windows, read a folder whatever its mode says.
  it.skipIf(!process.getuid || process.getuid() === 0)(
    'warns when a folder it cannot read stops the check of the source',
    async () => {
      const h = await harness(new FakeStepHook());
      await writeFile(
        join(h.cwd, 'stephook.config.ts'),
        "export default { siteKey: 'us1_abc' };\n",
      );
      const locked = join(h.cwd, 'locked');
      await mkdir(locked);
      await chmod(locked, 0o000);
      try {
        const result = await h.run('doctor');
        expect(result.code).toBe(0);
        expect(result.out).toContain(
          '▲ Could not check your source for site keys: EACCES at locked\n',
        );
        expect(result.out).toContain('▲ Not signed in');
      } finally {
        await chmod(locked, 0o700);
      }
    },
  );

  it('prints each line as soon as it is known', async () => {
    const h = await harness(new FakeStepHook());
    const printed: string[] = [];
    h.ctx.out = (line = '') => void printed.push(line);
    let before: string[] = [];
    h.ctx.credentials.get = async () => {
      before = [...printed];
      return undefined;
    };
    await h.run('doctor');
    expect(before.join('\n')).toContain('stephook 0.0.0-test');
    expect(before.join('\n')).not.toContain('Not signed in');
    expect(printed.join('\n')).toContain('Not signed in');
  });

  it('refuses a --url that is not an address before it prints anything', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('doctor', '--url', 'shop');
    expect(result.code).toBe(2);
    expect(result.out).toBe('');
    expect(result.err).toContain('--url is the address of your site');
  });
});
