---
'@stephook/sdk': minor
---

Agents can ask how a tool is going. While a call's run is going on, the page has a second tool, named after the first with `_status` at its end. It takes nothing, changes nothing and starts nothing, and gives the same `status` however often it is asked. Before, an agent had to repeat its call, which could start the task a second time.

What the user changes on the page now stands against any call, unless the call names the argument in `replace`. Answers list what the user changed in `changedByUser`. While a run waits for the user, a tool requires only the arguments of the steps that are left.

`CallStatus` has a new value, `ready_to_continue`: the user is done, and there are steps left. The script-tag build is about 0.8 kB larger.
