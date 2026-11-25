# @migaia/part-plugin-hooks-ahooks

part 宿主的 hook 插件：把 ahooks 3.11.0 里除请求类以外的 72 个 hook 全部登记为节点 hook（`ahooks.*@1`）。页面元数据在节点的 `hooks` 层里写 `{ "as": "size", "use": "ahooks.size@1" }`，React 渲染器就在这个节点的组件里调用真正的 `useSize`，结果用 `$hook` 读，回调变成 `hook:<as>.<事件>` 订阅，返回的函数变成 `part.hook.call@1` 可以调用的动作。

## 为什么选它

页面需要尺寸感知、计时刷新、悬停、本地存储状态这一类能力，但元数据里不能写代码时，用这个插件。它跑的是 ahooks 原样的 hook，不是仿写，所以防抖的边界、计时的清理、存储的序列化都和手写组件一致；导出代码时，每条用法也能还原成一次 `useX(...)` 调用。

## 从这里开始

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

hook 只在 React 渲染器里运行。每个 hook 的参数、结果、事件与动作见 [USEGUIDE.md](USEGUIDE.md)。
