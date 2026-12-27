/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.12.0',
  integrity: 'sha384-LCMiRcTucssVq+9tauQAipVDoSz/+5dcW4ZQbpdicx8j+QIzvd590poCAN+Fc6XV',
} as const;
