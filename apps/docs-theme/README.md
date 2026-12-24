# Docs theme

What the two halves of docs.stephook.com share, as a Starlight plugin: colours and fonts, the
Developers and Product tabs, one search over both halves, analytics, and a Markdown copy of every
page. `halves.mjs` says which half lives where.

It isn't published to npm. The product half installs it from a commit of this repository, so a
change here reaches that half when it moves to the new commit. Keep `workspace:` and `catalog:`
versions out of `package.json`: they don't resolve outside this workspace.
