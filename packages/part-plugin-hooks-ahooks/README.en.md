# @migaia/part-plugin-hooks-ahooks

Hook plugin for part hosts: it registers all 72 ahooks 3.11.0 hooks except the request hooks as node hooks (`ahooks.*@1`). Page metadata writes `{ "as": "size", "use": "ahooks.size@1" }` in a node's `hooks` layer, and the React renderer calls the real `useSize` inside that node's component. `$hook` reads the result, callbacks become `hook:<as>.<event>` subscriptions, and returned functions become actions that `part.hook.call@1` calls.

## Why choose it

Use it when pages need size awareness, timed refreshes, hover, storage-backed state and similar abilities, but metadata cannot contain code. It runs the ahooks hooks unchanged instead of imitating them, so debounce edges, timer cleanup and storage serialization match a hand-written component. When code is exported, each use also maps back to one `useX(...)` call.

## Start here

```ts
import { ahooksHooks } from '@migaia/part-plugin-hooks-ahooks'
import { reactPlugin } from '@migaia/part-plugin-react'

const host = await createPartHost({
  plugins: [reactPlugin(), ahooksHooks({ responsive: { sm: 0, md: 768, lg: 1200 } }), ...appPlugins]
})
```

```json
{ "part": "card@1",
  "hooks": [
    { "as": "size", "use": "ahooks.size@1" },
    { "as": "timer", "use": "ahooks.interval@1", "args": { "delay": 1000 } },
    { "as": "open", "use": "ahooks.boolean@1", "args": { "initial": false } }
  ],
  "on": {
    "hook:timer.tick": { "handler": "cmd.refresh@1" },
    "click": { "handler": "part.hook.call@1", "args": { "as": "open", "action": "toggle" } }
  } }
```

Hooks run only in the React renderer. The args, result, events and actions of every hook are in [USEGUIDE.en.md](USEGUIDE.en.md).
