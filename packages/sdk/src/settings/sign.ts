/**
 * Signs settings files for tests, the CLI and sites that host their own. Not for pages. Needs a
 * runtime with native ML-DSA, such as Node 24.7 or later.
 */
import type { SignedSettings } from '@stephook/protocol';
import { toBase64Url } from './base64url';
import type { SettingsPublicKey } from './keys';

export type { SettingsPublicKey } from './keys';

export interface SettingsSigningKey {
  alg: string;
  kid: string;
  privateKey: CryptoKey;
}

const algorithms: Record<string, { params: EcKeyGenParams & EcdsaParams; format: 'raw' }> = {
  ES256: { params: { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, format: 'raw' },
  // TypeScript's DOM library knows neither this algorithm nor its key format yet.
  'ML-DSA-65': {
    params: { name: 'ML-DSA-65' } as EcKeyGenParams & EcdsaParams,
    format: 'raw-public' as 'raw',
  },
};

/** Makes a key for each algorithm. `publicKeys` goes to the SDK; keep `signingKeys` secret. */
export async function createSettingsKeys(
  kid: string,
): Promise<{ publicKeys: SettingsPublicKey[]; signingKeys: SettingsSigningKey[] }> {
  const publicKeys: SettingsPublicKey[] = [];
  const signingKeys: SettingsSigningKey[] = [];
  for (const [alg, { params, format }] of Object.entries(algorithms)) {
    const pair = await crypto.subtle.generateKey(params, true, ['sign', 'verify']);
    const raw = new Uint8Array(await crypto.subtle.exportKey(format, pair.publicKey));
    publicKeys.push({ alg, kid, key: toBase64Url(raw) });
    signingKeys.push({ alg, kid, privateKey: pair.privateKey });
  }
  return { publicKeys, signingKeys };
}

/**
 * Signs the exact text of a settings file with every key given. Check it with `validateSettings`
 * first. A page rejects a file that lacks a signature for one of the algorithms it has keys for.
 */
export async function signSettings(
  text: string,
  keys: readonly SettingsSigningKey[],
): Promise<SignedSettings> {
  if (keys.length === 0) throw new Error('Give at least one key to sign with.');
  const bytes = new TextEncoder().encode(text);
  const signatures = await Promise.all(
    keys.map(async ({ alg, kid, privateKey }) => {
      const algorithm = Object.hasOwn(algorithms, alg) ? algorithms[alg] : undefined;
      if (!algorithm) throw new Error(`Can't sign with ${alg}. Use ES256 or ML-DSA-65.`);
      const sig = await crypto.subtle.sign(algorithm.params, privateKey, bytes);
      return { alg, kid, sig: toBase64Url(new Uint8Array(sig)) };
    }),
  );
  return { payload: toBase64Url(bytes), signatures };
}
