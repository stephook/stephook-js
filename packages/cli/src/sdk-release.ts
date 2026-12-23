/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.6.1',
  integrity: 'sha384-AGLEUTSVntZTCs0DNnqu+Cy5hiGhi0R3iU55J0d9ZJePQINLgYcj5JT6ZQVE00KR',
} as const;
