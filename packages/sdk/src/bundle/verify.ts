/** Loaded only when a signed bundle arrives, so it and its keys stay out of the core. */
import type { SignedBundle } from '@stephook/protocol';
import { fromBase64Url } from './base64url';
import { stephookFlagKeys, stephookKeys, type BundlePublicKey } from './keys';

type Bytes = Uint8Array<ArrayBuffer>;

export interface BundleVerifier {
  /** Checks a signature over the exact bytes of a bundle. */
  verify(key: Bytes, signature: Bytes, message: Bytes): Promise<boolean>;
  /**
   * Whether this browser can check the algorithm. Where it can't, the signature is not required.
   * An algorithm without this is required in every browser.
   */
  isSupported?(): Promise<boolean>;
}

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
const ML_DSA = 'ML-DSA-65';

const importMlDsa = (key: Bytes) =>
  // TypeScript's DOM library doesn't know this key format yet.
  crypto.subtle.importKey('raw-public' as 'raw', key, ML_DSA, false, ['verify']);

/**
 * The algorithms this release can check, by the name a signature gives in `alg`, each with the
 * browser's own code. To require ML-DSA-65 everywhere, once every browser has it, remove its
 * `isSupported`.
 */
export const bundleVerifiers: Readonly<Record<string, BundleVerifier>> = {
  ES256: {
    async verify(key, signature, message) {
      const publicKey = await crypto.subtle.importKey('raw', key, ECDSA, false, ['verify']);
      return crypto.subtle.verify(ECDSA, publicKey, signature, message);
    },
  },
  [ML_DSA]: {
    async verify(key, signature, message) {
      return crypto.subtle.verify(ML_DSA, await importMlDsa(key), signature, message);
    },
    // Any 1,952 bytes are a key, so only a browser without the algorithm refuses these.
    isSupported: () =>
      importMlDsa(new Uint8Array(1952)).then(
        () => true,
        () => false,
      ),
  },
};

export type Verified =
  { payload: string } | { rejected: 'bad_shape' | 'missing_alg' | 'unknown_key' | 'bad_signature' };

function isSigned(value: unknown): value is SignedBundle {
  const file = value as SignedBundle | null | undefined;
  return (
    typeof file?.payload === 'string' &&
    Array.isArray(file.signatures) &&
    file.signatures.every(
      (each) =>
        typeof each?.alg === 'string' &&
        typeof each.kid === 'string' &&
        typeof each.sig === 'string',
    )
  );
}

/**
 * Returns the signed text if, for every algorithm among `keys` that this browser supports, the file
 * has a signature by one of them and it verifies. The keys and the browser decide what is required,
 * never the file, so removing a signature can't weaken the check. A signature of an algorithm
 * without a key is ignored: files can gain one before every page knows it. Throws if this browser
 * can't check the file.
 */
export async function verifyBundle(
  file: unknown,
  keys: readonly BundlePublicKey[] = stephookKeys,
  verifiers = bundleVerifiers,
): Promise<Verified> {
  if (!isSigned(file)) return { rejected: 'bad_shape' };
  if (keys.length === 0) return { rejected: 'unknown_key' };

  let message: Bytes;
  let checked = false;
  try {
    message = fromBase64Url(file.payload);
  } catch {
    return { rejected: 'bad_shape' };
  }
  for (const alg of new Set(keys.map((key) => key.alg))) {
    const verifier = Object.hasOwn(verifiers, alg) ? verifiers[alg] : undefined;
    if (!verifier) throw new Error(`This version of the SDK can't check ${alg} signatures.`);
    if (verifier.isSupported && !(await verifier.isSupported())) continue;

    const signatures = file.signatures.filter((each) => each.alg === alg);
    if (signatures.length === 0) return { rejected: 'missing_alg' };
    const findKey = (kid: string) => keys.find((key) => key.alg === alg && key.kid === kid);
    const signature = signatures.find(({ kid }) => findKey(kid));
    if (!signature) return { rejected: 'unknown_key' };

    let bytes: Bytes;
    try {
      bytes = fromBase64Url(signature.sig);
    } catch {
      return { rejected: 'bad_shape' };
    }
    const key = fromBase64Url(findKey(signature.kid)!.key);
    if (!(await verifier.verify(key, bytes, message))) return { rejected: 'bad_signature' };
    checked = true;
  }
  if (!checked) throw new Error('This browser supports none of the algorithms.');
  return { payload: new TextDecoder().decode(message) };
}

/** Checks StepHook's global flag as a bundle is checked, with the flag's own keys. */
export const verifyFlags = (file: unknown, keys = stephookFlagKeys): Promise<Verified> =>
  verifyBundle(file, keys);
