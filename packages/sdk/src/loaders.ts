/**
 * The code a page loads only when it needs it, each in its own chunk. The script tag is one file
 * and has nothing to load, so its build puts `script/loaders.ts` in place of this one.
 */
export const loadVerify = () => import('./bundle/verify');
export const loadValidate = () => import('@stephook/protocol/validate');
/** The official polyfill, unmodified. */
export const loadPolyfill = (): Promise<unknown> => import('@w3c/webmcp-polyfill/auto');
/** Whether this is the script tag, which has no `wrap` and no API tools. */
export const isScript = false;
