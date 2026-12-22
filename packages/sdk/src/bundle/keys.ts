export interface BundlePublicKey {
  /** `ES256` or `ML-DSA-65`. A bundle needs a signature for every algorithm in a list of keys. */
  alg: string;
  kid: string;
  /** The raw public key in base64url. ES256: the 65-byte uncompressed point. ML-DSA-65: 1,952 bytes. */
  key: string;
}

/**
 * StepHook's own keys, the current and the next one for each algorithm, so that a release already
 * knows the next key when signing moves to it. Empty until the production keys exist: every
 * bundle is rejected as `unknown_key`, and pages run only what their own code registers.
 */
export const stephookKeys: readonly BundlePublicKey[] = [];

/**
 * The keys that sign StepHook's global flag. They are not the bundles' keys: whoever may switch the
 * flag can sign no bundle with them, and a bundle can't pass as a flag. Empty until the production
 * keys exist: every flag file is then unreadable, and a page carries on.
 */
export const stephookFlagKeys: readonly BundlePublicKey[] = [];
