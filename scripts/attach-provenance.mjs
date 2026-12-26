// Attaches npm's provenance to the GitHub releases that don't have it yet.
//
// npm makes the provenance when the release workflow publishes: a signed statement of which commit
// and workflow built the package. It is public only once a maintainer has approved the version, so
// the release workflow can't attach it. This runs later (release-provenance.yml).
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REGISTRY = 'https://registry.npmjs.org';
const SLSA = 'https://slsa.dev/provenance/';
const REPOSITORY = 'https://github.com/stephook/stephook-js';
const WORKFLOW = '.github/workflows/release.yml';
/** The end of the name by which tools, OpenSSF Scorecard among them, know a provenance file. */
const EXTENSION = '.intoto.jsonl';

/** `@stephook/sdk@0.8.0` as its two parts. Undefined for a tag that is no package's release. */
export function packageOf(tag) {
  const [, name, version] = /^((?:@[\w.-]+\/)?[\w.-]+)@(\d[\w.+-]*)$/.exec(tag) ?? [];
  return name && { name, version };
}

export const fileName = ({ name, version }) =>
  `${name.replace(/^@/, '').replaceAll('/', '-')}-${version}${EXTENSION}`;

/**
 * The provenance as one line of JSON. Throws unless it is about the very file npm serves, and says
 * that this repository's release workflow built it.
 */
export function provenanceOf({ name, version }, attestations, integrity) {
  const bundle = attestations.find(({ predicateType }) => predicateType.startsWith(SLSA))?.bundle;
  if (!bundle) throw new Error('npm has no provenance for it.');
  const statement = JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, 'base64').toString('utf8'));

  const purl = `pkg:npm/${name.replaceAll('@', '%40')}@${version}`;
  const served = Buffer.from(integrity.replace(/^sha512-/, ''), 'base64').toString('hex');
  const isSubject = (each) => each.name === purl && each.digest.sha512 === served;
  if (!statement.subject.some(isSubject)) {
    throw new Error('The provenance is about another file than the one npm serves.');
  }
  const { repository, path } = statement.predicate.buildDefinition.externalParameters.workflow;
  if (repository !== REPOSITORY || path !== WORKFLOW) {
    throw new Error(`It was built by ${repository} ${path}, not by the release workflow.`);
  }
  return `${JSON.stringify(bundle)}\n`;
}

async function read(fetch, url) {
  const response = await fetch(url, { signal: globalThis.AbortSignal.timeout(30_000) });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  return response.json();
}

/**
 * Goes through the releases, each `{ tag_name, assets: [{ name }] }`, and hands `attach` a file for
 * each one that has none. One that npm hasn't made public yet is left for the next run.
 */
export async function attachProvenance({ releases, fetch, attach }) {
  const lines = [];
  let ok = true;
  for (const { tag_name: tag, assets } of releases) {
    const released = packageOf(tag);
    if (!released || assets.some(({ name }) => name.endsWith(EXTENSION))) continue;
    const { name, version } = released;
    try {
      const path = encodeURIComponent(name);
      const [found, manifest] = [
        await read(fetch, `${REGISTRY}/-/npm/v1/attestations/${path}@${version}`),
        await read(fetch, `${REGISTRY}/${path}/${version}`),
      ];
      if (!found || !manifest) {
        lines.push(`${tag}: not public on npm yet, or published without provenance.`);
        continue;
      }
      const text = provenanceOf(released, found.attestations, manifest.dist.integrity);
      await attach(tag, fileName(released), text);
      lines.push(`${tag}: attached ${fileName(released)}.`);
    } catch (error) {
      ok = false;
      lines.push(`${tag}: ${error.message}`);
    }
  }
  return { ok, lines };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dryRun = process.argv.includes('--dry-run');
  const repo = process.env.GITHUB_REPOSITORY ?? 'stephook/stephook-js';
  const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
  const folder = mkdtempSync(join(tmpdir(), 'provenance-'));

  const { ok, lines } = await attachProvenance({
    releases: JSON.parse(gh('api', `repos/${repo}/releases?per_page=30`)),
    fetch: globalThis.fetch,
    attach(tag, name, text) {
      const file = join(folder, name);
      writeFileSync(file, text);
      if (!dryRun) gh('release', 'upload', tag, file, '--repo', repo);
    },
  });
  console.log(lines.join('\n') || 'Every release has its provenance.');
  if (dryRun) console.log(`Dry run: the files are in ${folder}, and no release was changed.`);
  if (!ok) process.exitCode = 1;
}
