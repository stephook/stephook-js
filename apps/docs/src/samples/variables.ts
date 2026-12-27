import { stephook } from '@stephook/sdk/browser';

/** Your own code: asks your session or your server who is signed in now. */
declare function getCurrentUser(): Promise<{ fullName: string; phone: string | null } | null>;

stephook.init({
  siteKey: 'us1_abc123',
  variables: {
    customerName: async () => (await getCurrentUser())?.fullName,
    phone: async () => (await getCurrentUser())?.phone,
  },
});
