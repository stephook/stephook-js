/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.14.1',
  integrity: 'sha384-Ol3gLMW6Jpnw+3C8D99Nx+RcV8Wuk9W3MjtMhG30blyHGmmU7Gw5zxeDRNlTVb8Q',
} as const;
