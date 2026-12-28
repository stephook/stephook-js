/**
 * The SDK release the script tag pins, with its Subresource Integrity hash. The same as the
 * script-tag quickstart in apps/docs: a test fails when the two differ. Raise both with a release.
 */
export const sdkRelease = {
  version: '0.14.0',
  integrity: 'sha384-irLSfix9aIRCHsCaF39a8RL4sQKboX+NiGHwJaLzA+ZOsTm/k6+LUSoB9+0gRUof',
} as const;
