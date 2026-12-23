/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.6.0',
  integrity: 'sha384-KE7x9AF5letLf421SfnIEnwfQIWWSCK7B4LrcQsBHVat9xh9PZrV5B+QIT0Q5RFa',
} as const;
