import { stephook } from '@stephook/sdk/browser';

export default defineNuxtPlugin(() => {
  stephook.init({ siteKey: 'us1_abc123' });
});
