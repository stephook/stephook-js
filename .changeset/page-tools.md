---
'@stephook/sdk': minor
---

`stephook.tools()` gives your own chatbot the tools your product team built for the page: a name, a description, a JSON Schema and a `call` function for each. It works with any model and needs no WebMCP. Where the user has to confirm, `call` answers `waiting_for_confirmation` straight away instead of waiting. WebMCP registers the same tools, where it is turned on.
