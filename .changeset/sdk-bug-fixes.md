---
'@stephook/sdk': patch
---

- A person who opens a journey link is no longer counted as `likely_agent` because the SDK filled in the form. With a targeting rule for likely agents, that also stopped the link half-way.
- The browser's autofill no longer causes an error in the page's console, from a `keydown` event with no key.
- A journey whose `start` page or `waitFor` address has letters such as `é` is now found on that page.
- An argument whose `pattern` is not a valid regular expression no longer fails every call: the pattern is left out, and the site checks the value.
- `openJourneyLink` in `@stephook/sdk/testing` no longer misses events when the page before had already said more than the new one.
