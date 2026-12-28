---
'@stephook/sdk': patch
---

What the user changes on the page stands. When a user corrected a field that a call had filled in, the next call with the same arguments put the old value back. Now their value stays, also after the page loads again, and the answer's `message` names the field they changed, never its value. A new value from the agent still replaces it.
