/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.3.0',
  integrity: 'sha384-7pKXvdaNLT84+3nV5QcACVhSD62NDFKX501UNxjuq6UMcDS3IElgSdlrROLYmybQ',
} as const;
