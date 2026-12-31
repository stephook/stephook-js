'use client';

import { stephook } from '@stephook/sdk/browser';
import { useEffect } from 'react';

let started = false;

/** Starts StepHook once in the browser. It renders nothing. */
export function StepHook() {
  useEffect(() => {
    if (started) return;
    started = true;
    const siteKey = process.env.NEXT_PUBLIC_STEPHOOK_SITE_KEY;
    stephook.init(siteKey ? { siteKey } : {});
  }, []);
  return null;
}
