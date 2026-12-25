/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.7.1',
  integrity: 'sha384-OVKaL/K1oKgrPxk3ANcsX4/PjZx2bya9k2PNN+058GSg96VQ65F5clyyWXXHFDqV',
} as const;
