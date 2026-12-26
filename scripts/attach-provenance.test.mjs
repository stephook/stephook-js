import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { attachProvenance, fileName, packageOf, provenanceOf } from './attach-provenance.mjs';

const sdk = { name: '@stephook/sdk', version: '0.8.0' };
const digest = Buffer.alloc(64, 7);
const integrity = `sha512-${digest.toString('base64')}`;

function attestations({
  subject = 'pkg:npm/%40stephook/sdk@0.8.0',
  repository = 'https://github.com/stephook/stephook-js',
} = {}) {
  const statement = {
    subject: [{ name: subject, digest: { sha512: digest.toString('hex') } }],
    predicate: {
      buildDefinition: {
        externalParameters: { workflow: { repository, path: '.github/workflows/release.yml' } },
      },
    },
  };
  const payload = Buffer.from(JSON.stringify(statement)).toString('base64');
  return [
    { predicateType: 'https://github.com/npm/attestation/tree/main/specs/publish/v0.1' },
    { predicateType: 'https://slsa.dev/provenance/v1', bundle: { dsseEnvelope: { payload } } },
  ];
}

const json = (value) => new globalThis.Response(JSON.stringify(value));
const npm = async (url) =>
  url.includes('/attestations/')
    ? json({ attestations: attestations() })
    : json({ dist: { integrity } });

describe('the provenance on a release', () => {
  it('reads the package from the tag', () => {
    expect(packageOf('@stephook/sdk@0.8.0')).toEqual(sdk);
    expect(packageOf('stephook@0.6.0')).toEqual({ name: 'stephook', version: '0.6.0' });
    expect(packageOf('v1')).toBeUndefined();
    expect(fileName(sdk)).toBe('stephook-sdk-0.8.0.intoto.jsonl');
  });

  it('is one line of JSON', () => {
    const text = provenanceOf(sdk, attestations(), integrity);
    expect(text.trimEnd()).not.toContain('\n');
    expect(JSON.parse(text)).toHaveProperty('dsseEnvelope');
  });

  it('is refused when it is about another file, package or repository', () => {
    const other = `sha512-${Buffer.alloc(64, 8).toString('base64')}`;
    expect(() => provenanceOf(sdk, attestations(), other)).toThrow(/another file/);
    const subject = 'pkg:npm/%40stephook/cli@0.8.0';
    expect(() => provenanceOf(sdk, attestations({ subject }), integrity)).toThrow(/another file/);
    const repository = 'https://github.com/someone/else';
    expect(() => provenanceOf(sdk, attestations({ repository }), integrity)).toThrow(/someone/);
    expect(() => provenanceOf(sdk, [], integrity)).toThrow(/no provenance/);
  });

  it('goes only to the releases without it', async () => {
    const attach = vi.fn();
    const releases = [
      { tag_name: '@stephook/sdk@0.8.0', assets: [{ name: 'sbom-stephook-sdk.cdx.json' }] },
      { tag_name: 'stephook@0.6.0', assets: [{ name: 'stephook-0.6.0.intoto.jsonl' }] },
      { tag_name: 'v1', assets: [] },
    ];
    const { ok } = await attachProvenance({ releases, fetch: npm, attach });
    expect(ok).toBe(true);
    expect(attach.mock.calls.map(([tag, name]) => [tag, name])).toEqual([
      ['@stephook/sdk@0.8.0', 'stephook-sdk-0.8.0.intoto.jsonl'],
    ]);
  });

  it('waits for a version that nobody has approved yet, and fails when npm is down', async () => {
    const attach = vi.fn();
    const releases = [{ tag_name: '@stephook/sdk@0.8.0', assets: [] }];
    const answering = (status) => async () => new globalThis.Response('', { status });
    const waiting = await attachProvenance({ releases, fetch: answering(404), attach });
    expect(waiting).toMatchObject({ ok: true, lines: [expect.stringMatching(/not public/)] });
    const down = await attachProvenance({ releases, fetch: answering(503), attach });
    expect(down.ok).toBe(false);
    expect(attach).not.toHaveBeenCalled();
  });
});
