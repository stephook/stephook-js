import { stephook } from '@stephook/sdk/browser';

export function onSignedOut() {
  stephook.clearVariables();
}
