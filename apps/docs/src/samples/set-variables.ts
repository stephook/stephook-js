import { stephook } from '@stephook/sdk/browser';

export function onSignedIn(user: { fullName: string; phone: string | null }) {
  stephook.setVariable('customerName', user.fullName);
  stephook.setVariable('phone', user.phone);
}
