/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.9.0',
  integrity: 'sha384-XBckDJN/xRKT5MAX9PaHkqk5m9y5qzn2fFTAmTUDrVbtFeLLGPxSqFlM/h1tc3Xi',
} as const;
