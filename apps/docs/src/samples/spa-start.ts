// First in your app's entry file, so a link is read before the router can drop it.
import { stephook } from '@stephook/sdk/browser';

stephook.init({ siteKey: 'us1_abc123' });

// Import and start your router and your app below.
