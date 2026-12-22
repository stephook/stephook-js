// Run before a release is published. Fails when StepHook signs what it serves and the SDK about to
// be published can't check it: its key list is empty or out of date, or the publisher writes a
// signature in a form the SDK doesn't take (ES256 is the 64 bytes `r || s`, not DER). Such an SDK
// would be published without an error and use nothing StepHook serves.
//
// Until StepHook signs anything, or when it can't be reached, there is nothing to check against
// and the release goes ahead.
import { pathToFileURL } from 'node:url';

export const CDN = 'https://cdn.stephook.com/v1';

const isSigned = (file) => Array.isArray(file?.signatures) && typeof file.payload === 'string';

async function read(fetch, url) {
  try {
    const response = await fetch(url, { signal: globalThis.AbortSignal.timeout(10_000) });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Checks the files StepHook serves with the SDK's own keys: the global flag and, when `site` names
 * a site key of StepHook's own, that site's bundle. Returns what to print and whether to stop.
 */
export async function checkKeys({ fetch, verifyFlags, verifyBundle, site }) {
  const files = [
    { what: 'The global flag', url: `${CDN}/flags.json`, verify: verifyFlags },
    ...(site
      ? [
          {
            what: `The bundle of ${site}`,
            url: `${CDN}/${encodeURIComponent(site)}/bundle.json`,
            verify: verifyBundle,
          },
        ]
      : []),
  ];
  const lines = [];
  let ok = true;
  for (const { what, url, verify } of files) {
    const file = await read(fetch, url);
    if (!isSigned(file)) {
      lines.push(`${what} is not signed yet, or can't be read: nothing to check (${url}).`);
      continue;
    }
    let result;
    try {
      result = await verify(file);
    } catch (error) {
      result = { rejected: String(error) };
    }
    if ('rejected' in result) {
      ok = false;
      lines.push(
        `${what} is signed, and this SDK can't check it (${result.rejected}). ` +
          'Publishing it would ship an SDK that uses nothing StepHook serves. ' +
          'unknown_key: add the production keys to packages/sdk/src/bundle/keys.ts. ' +
          'bad_signature: the publisher must write ES256 as the 64 bytes r || s, not DER.',
      );
    } else lines.push(`${what} checks out with this SDK's keys.`);
  }
  return { ok, lines };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const sdk = await import(new URL('../packages/sdk/dist/sign.js', import.meta.url).href);
  const { ok, lines } = await checkKeys({
    fetch: globalThis.fetch,
    verifyFlags: sdk.verifyFlags,
    verifyBundle: sdk.verifyBundle,
    site: process.env.STEPHOOK_CANARY_SITE,
  });
  for (const line of lines) console.log(line);
  if (!ok) process.exit(1);
}
