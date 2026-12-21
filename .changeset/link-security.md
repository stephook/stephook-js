---
'@stephook/protocol': minor
'@stephook/sdk': minor
---

Security fixes from the December review. A link now presses only links to another page of the site (an `<a href>` on the page's origin, outside a form); at any other button, such as Review, Next or Search, the link stops as it does at a confirmation and the user presses it, so a link from another site can't press the site's buttons. `openJourneyLink` reports that button as `stoppedAt`. Settings and journeys can no longer make a `passkey` or `out-of-band` confirmation optional: validation refuses it and the SDK ignores it. A response goal's `report` sends only single values (text cut to 128 characters), at most 8, and only from the site's own hosts. Validation warns when a `pay.` or `account` journey offered by link has only an `ask` confirmation. A link never fills a field whose name or id says it takes a card number, CVV, IBAN or sort code. Link values kept for a later page are dropped after 10 minutes. A schema `pattern` is tried only on values up to 1,024 characters. `brief()` treats an answer over 64 KB as no answer. The SDK checks that a bundle's `allowedHosts` is a list.
