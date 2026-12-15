/**
 * The settings file: what a product team changes without a release. It is data only, for one site
 * and environment, and the format is open, so a site can host its own.
 */
export interface Settings {
  $schema?: string;
  site: string;
  environment: string;
  /** Only goes up. A page never goes back to a lower one. */
  version: number;
  publishedAt: string;
  /** Stops every journey on the site. */
  paused?: boolean;
  /** By journey id. A journey that isn't listed runs on its defaults in code. */
  journeys: Record<string, JourneySettings>;
}

export interface JourneySettings {
  /** `false` stops the journey. */
  enabled?: boolean;
  /** The name agents call the journey's tool by. Letters, digits and underscores. */
  toolName?: string;
  /** Replaces the text in code, by the keys `listKeys` gives. */
  text?: Record<string, string>;
  /** By step id: whether the person must confirm. */
  confirm?: Record<string, { required?: boolean }>;
}

/** A settings file as it is served: the exact bytes that were signed, and their signatures. */
export interface SignedSettings {
  /** The settings file's bytes, in base64url. */
  payload: string;
  signatures: SettingsSignature[];
}

export interface SettingsSignature {
  /** `ES256` and `ML-DSA-65` today. A page ignores an algorithm it has no key for, so a file can gain another. */
  alg: string;
  /** Names the key that signed. */
  kid: string;
  /** In base64url. For ES256, the 64 bytes `r || s`, not DER. */
  sig: string;
}
