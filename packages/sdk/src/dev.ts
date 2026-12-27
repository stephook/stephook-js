/**
 * The development overlay: `@stephook/sdk/dev`. Import it only in development, for example behind
 * `import.meta.env.DEV`. It opens only on this machine, and nothing else in the SDK imports it, so
 * a production bundle holds none of it.
 */
export { exampleArgs, overlay, OVERLAY_TAG, promptFor, type OverlayOptions } from './dev/overlay';
