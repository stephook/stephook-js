---
'@stephook/cli': minor
---

Agents and developers can see the live page.

- `stephook look [address]` lists every `data-stephook` on a page of your running app: the element, whether a visitor could use it now, which kinds of step fit it and what it offers to choose from. It also says which journeys can start there. The local MCP server has it as the tool `look`.
- When a step of `stephook try` fails, the answer says whether its element was missing, hidden, disabled or covered, and lists what was marked on the page at that moment.
- `stephook try --all` runs every journey, side by side.
- `stephook guide` has the agent look at the page before it writes a journey.
