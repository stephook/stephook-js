export interface SettingsPublicKey {
  /** `ES256` or `ML-DSA-65`. A file needs a signature for every algorithm in a list of keys. */
  alg: string;
  kid: string;
  /** The raw public key in base64url. ES256: the 65-byte uncompressed point. ML-DSA-65: 1,952 bytes. */
  key: string;
}

/**
 * StepHook's own keys, the current and the next one for each algorithm, so that a release already
 * knows the next key when signing moves to it. Empty until the production keys exist: every hosted
 * file is rejected as `unknown_key`, and pages run on their defaults in code.
 */
export const stephookKeys: readonly SettingsPublicKey[] = [];
