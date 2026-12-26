/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.8.0',
  integrity: 'sha384-mCDJMT9qzR6bm89T25t4SOYr3TaXjXuWVBWhYOpxS2L3q0lojKfUJQDWzn/5vHH3',
} as const;
