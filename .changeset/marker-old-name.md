---
'@stephook/cli': minor
---

The setup guide, messages and samples use the new marker attributes, `data-stephook` and `data-stephook-id`, which need `@stephook/sdk` 0.9.0 or later. A new check, `marker-old-name`, warns about each file that still has `data-stephook-key` or `data-stephook-value`. Those still work, but a later release will stop reading them. See [the old names](https://docs.stephook.com/sdk/markers/#the-old-names).
