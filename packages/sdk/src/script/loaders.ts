/** What the script-tag build has in place of `../loaders`: one file, which loads no code later. */
import { verifyBundle, verifyFlags } from '../bundle/verify';

export const loadVerify = () => Promise.resolve({ verifyBundle, verifyFlags });

/** Debug checks need the npm package. */
export const loadValidate = () =>
  Promise.reject(
    new Error('Debug checks need the npm package: import @stephook/sdk/browser in your build.'),
  );

/**
 * A polyfill loaded from here would be left unchecked by SRI. A site that offers WebMCP adds the
 * official polyfill's own tag first.
 */
export const loadPolyfill = () =>
  Promise.reject(
    new Error(
      'This browser has no WebMCP. Add the WebMCP polyfill tag before the StepHook tag: ' +
        'https://cdn.jsdelivr.net/npm/@w3c/webmcp-polyfill/dist/polyfill.js',
    ),
  );

export const isScript = true;
