#!/usr/bin/env node
// Publishes an empty 0.0.0 placeholder of each package that npm doesn't have yet, so npm lets you
// add a trusted publisher to it.
// Dry run by default. Pass --publish to really publish. Run it yourself, with `npm login` done
// or a short-lived granular token in NPM_CONFIG_TOKEN. See RELEASING.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const names = ['@stephook/protocol', '@stephook/sdk', '@stephook/cli', 'stephook'];
const publish = process.argv.includes('--publish');

/** Only npm's own "not found" counts: with no network, nothing is published. */
async function exists(name) {
  const { status } = await globalThis.fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}`,
  );
  if (status !== 200 && status !== 404) throw new Error(`npm answered ${status} for ${name}`);
  return status === 200;
}

for (const name of names) {
  if (await exists(name)) {
    console.log(`${name} is on npm already`);
    continue;
  }
  const dir = mkdtempSync(join(tmpdir(), 'stephook-placeholder-'));
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify(
      {
        name,
        version: '0.0.0',
        description: 'Placeholder. The first real release is published from CI.',
        license: 'Apache-2.0',
        repository: { type: 'git', url: 'git+https://github.com/stephook/stephook-js.git' },
      },
      null,
      2,
    ),
  );
  const args = ['publish', '--access', 'public', ...(publish ? [] : ['--dry-run'])];
  console.log(`${publish ? 'Publishing' : 'Dry run for'} ${name}@0.0.0`);
  execFileSync('npm', args, { cwd: dir, stdio: 'inherit' });
}
