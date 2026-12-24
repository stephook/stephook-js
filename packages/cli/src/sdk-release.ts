/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.7.0',
  integrity: 'sha384-CM8G58t8ZCK048p700cAvoFMEFX+hTEThplYTYao89BxQjx8yGyqoCu8hwZVuq8i',
} as const;
