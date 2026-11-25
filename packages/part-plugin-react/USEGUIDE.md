# `@migaia/part-plugin-react` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。`react` 与 `react-dom` 19.x 是 peer 依赖，需与 `@migaia/part-plugin-dom` 一起安装。

## 按场景查找

| 你遇到的问题                                   | API / 写法                                   | 看这一节                                            |
| ---------------------------------------------- | -------------------------------------------- | --------------------------------------------------- |
| 把现有 shadcn 组件变成 part                    | `bindReactComponent`                         | [包装现有组件](#包装现有组件)                       |
| 组件的回调名和事件名不一样                     | `mapping.events`                             | [事件与回调](#事件与回调)                           |
| Radix 弹窗自己管焦点，但宿主要知道它开没开     | `managedBy: 'component'`、`states.openChange` | [组件自管的打开状态](#组件自管的打开状态)          |
| 改一个状态，不想整页重渲                       | `useTracked`（内部）                         | [只重渲读到状态的节点](#只重渲读到状态的节点)       |
| 渲染一个由状态驱动的列表                       | `template`、`$item`                           | [列表行](#列表行)                                   |
| `aria-expanded` 跟着状态变                     | `aria.fromState`                             | [由状态派生 aria](#由状态派生-aria)                 |
| 一个组件渲染失败不能拖垮整页                   | 节点错误边界                                 | [故障隔离](#故障隔离)                               |
| 给每个挂载包主题或组件库的 Provider | `providers` | [选项一览](#选项一览) |
| 选项满足不了，要扩展渲染行为 | 选项 → Feature/hook → 新插件 | [增强顺序](#增强顺序) |
| 部件组件里要读写状态或挂载另一份蓝图 | `usePartHost` | [在组件里取得宿主](#在组件里取得宿主) |
| 节点移除时先播完淡出动画 | `motion.exit` | [离场动画](#离场动画) |
| 数据没到之前整块显示一个加载占位，组件只拿到就绪的数据 | `mode: 'suspense'`、`suspense@1` | [挂起读取与 `suspense@1`](#挂起读取与-suspense1) |
| 读取失败后让用户点“重试”重新读 | `errorFallback` 的 `retry`、`resetOnRetry` | [挂起读取与 `suspense@1`](#挂起读取与-suspense1) |
| 引擎插件（如 TanStack Query）的 Provider 要包在每个挂载外面 | 插件体 `reactProviders` | [根提供者](#根提供者) |
| 用 `useState`、`useTransition` 这类 React hook，但仍写在元数据里 | `hooks` 层、`react.*@1` | [Hook 与部件状态](#hook-与部件状态) |
| 点击后先显示旧内容，新内容准备好再切换 | `reactPartState()`、订阅 `transition` | [Hook 与部件状态](#hook-与部件状态) |
| 表单提交时按钮显示“提交中” | `<form action>`、`react.formStatus@1` | [表单 action](#表单-action) |
| 页面要读 React context 里的主题或用户 | `defineContextNamespace` | [context 命名空间](#context-命名空间) |

## 安装

`reactPlugin(options)` 是插件工厂（插件名 `part-react`），装在 `domPlugin()` 之后。往目录提交部件的插件放进项目，入口只写三步：

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin({ providers: [ThemeProvider] }), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

选项可以写在宿主级 `createPartHost({ config: { 'part-react': {...} } })`、工厂参数 `reactPlugin({...})`，或运行中用 `host.configure('part-react', {...})` 修改，后者覆盖前者。普通对象按键合并，数组（如 `providers`）和函数、组件整个替换。

## 选项一览

| 选项 | 默认值 | 作用 |
|---|---|---|
| `errorFallback` | `null` | 节点渲染失败时在原位置显示的组件，收到 `{ address, error, retry }`；调用 `retry()` 重新渲染该节点。`null` 什么也不显示。报告行为不变（`RENDER_FAILED`） |
| `element` | `'ref'` | 绑定没有写 `mapping.element` 时取根元素的方式：`ref` 要求组件把 `ref` 转发到根元素；`query` 在组件外包一层 `display: contents` 容器 |
| `root.identifierPrefix` | 不设置 | 传给每个挂载的 `createRoot`，同一页面有多个 React 根时让 `useId` 不冲突 |
| `root.onRecoverableError` | 不设置 | 传给每个挂载的 `createRoot`，接收 React 自己恢复的错误 |
| `strictMode` | `false` | 每个挂载外包 `<StrictMode>`，开发时用来发现副作用问题 |
| `virtual.overscan` | `3` | 虚拟滚动模板没写 `overscan` 时，可见范围前后各多渲染的行数 |
| `providers` | `[]` | 每个挂载依次包裹的应用 Provider（主题、组件库上下文、国际化等），数组第一项在最外层。插件经 `reactProviders` 提交的 Provider 包在它们外面，见[根提供者](#根提供者) |

默认值导出为 `REACT_DEFAULTS`，取元素方式的取值导出为 `ElementMode`，替代组件的属性类型是 `IErrorFallbackProps`。

```tsx
import { reactPlugin, type IErrorFallbackProps } from '@migaia/part-plugin-react'

function NodeError(props: IErrorFallbackProps) {
  return <div role="alert">这一块暂时无法显示（{props.address}）</div>
}

reactPlugin({ errorFallback: NodeError, providers: [ThemeProvider, TooltipProvider] })
```

选项只改变运行时行为，不改变目录内容。运行中修改走 `host.configure('part-react', patch)`：宿主用新选项重新生成渲染插件并替换，随后重建全部挂载（挂载句柄不变）；组件状态会丢失，所以不要用它做高频切换。dom 插件被 `configure` 替换时，依赖它的本插件也会重启。

## 增强顺序

需要改变渲染行为时，按下面的顺序找第一个够用的办法：

1. **选项。** 替代组件、取元素方式、Provider、`StrictMode`、`createRoot` 选项、overscan，改选项即可。
2. **Feature 与 hook。** 部件组件需要宿主时用 `usePartHost()`（见下一节）；需要元素尺寸、可见性或动效时用 dom 插件的 Feature（`events.observe`、`motion`），见 `@migaia/part-plugin-dom` 使用手册。
3. **新插件。** 要新增部件，就写插件提交部件和 `bindReactComponent` 绑定。

需要外层上下文的部件用 `providers` 选项，需要宿主的部件用 `usePartHost()`；两者都不会在插件替换后指向旧对象。

## 包装现有组件

```tsx
import { definePart, definePartPlugin, createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { bindReactComponent, reactPlugin } from '@migaia/part-plugin-react'
import { Button } from '@/components/ui/button'

const button = definePart({ id: 'button@1', props: buttonProps })
const app = definePartPlugin({
  name: 'app',
  parts: [button],
  implementations: [bindReactComponent(button, Button)]
})

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), app] })
await host.ready()
await host.blueprint.load(blueprint)
host.mount(document.getElementById('root'), blueprint.id)
```

每次 `mount` 用一个独立的 React 根。根元素默认通过 `ref` 获得，`memo`、`forwardRef`、`lazy` 包装的组件可以直接绑定。组件不转发 `ref` 时用 `mapping.element: 'query'`：渲染器在组件外包一个 `display: contents` 容器，用它承载 DOM 行为。默认 `ref` 方式下，组件挂载后第一个 layout effect 时 ref 还没收到元素，就经宿主诊断报告一次 `PART_ELEMENT_MISSING`（带地址和 part id），该次挂载不挂接修饰符等依赖元素的行为。`partom extract` 能从 shadcn 源码生成这类绑定的草稿。

## 事件与回调

```ts
bindReactComponent(combobox, Combobox, {
  props: { value: 'selected' },
  events: { valueChange: 'onValueChange' },
  slots: { empty: 'emptyState' }
})
```

`props` 改名 part prop 到组件 prop；`events` 把组件回调接到 part 的 `component` 事件，回调参数成为事件 `detail`；`slots` 决定 slot 放进 `children` 还是具名 prop。

## 组件自管的打开状态

Radix 一类组件自己处理焦点、Esc 和层级。part 声明 `managedBy: 'component'`，宿主就不调用 DOM 插件的焦点与层级管理。打开状态仍由宿主保存：宿主把 `states.openState` 对应的 prop 绑到状态路径；组件触发 `states.openChange` 声明的回调时，渲染器先把新值写回该路径，再派发事件。

```ts
definePart({
  id: 'dialog@1',
  behavior: { managedBy: 'component', states: { names: ['open'], openState: 'open', openChange: 'openChange' } },
  events: { openChange: { kind: 'component' } }
})
```

## 只重渲读到状态的节点

每个节点只订阅自己的地址，绑定值在宿主的反应式运行时上追踪读取。写一个状态路径，只有读取过它的节点重渲；宿主 `patch` 后也只通知变化的地址。

## 列表行

```json
{
  "tag": "list@1",
  "id": "rows",
  "template": {
    "itemKey": "id",
    "items": { "$state": "page.rows" },
    "node": {
      "tag": "item@1",
      "id": "item",
      "facets": { "props": { "label": { "$item": "name" } }, "events": { "click": { "handler": "open-row@1" } } }
    }
  }
}
```

模板宿主按 `rows` 每行渲染一次模板节点，追加在它的子节点之后。行键是该行 `itemKey` 字段的字符串值，同时作为 React key；行内所有节点的地址带 `@item:<行键>`，`$item` 绑定读取当前行。行实例自己不挂监听：宿主元素为模板节点的事件各挂一个委托监听，按点击位置找到行，再以行实例地址派发，effect 从 `event.itemKey` 得到行键。模板节点的样式规则由宿主元素写入和移除，所有行共享。

限制：模板节点若声明打开状态，各行共享同一个状态路径。

## 大列表只渲染可见行

模板写 `virtual: { itemHeight, overscan }`（`overscan` 不写时取选项 `virtual.overscan`，默认 3）时，渲染器只为可见范围内的行（前后各多 `overscan` 行）创建节点，行地址 `…@item:<key>` 也只存在于这些行。被跳过的高度由前后两个占位元素撑出（宿主为 `tbody` 时是 `<tr>`，`ul`/`ol` 时是 `<li>`，其他为 `<div>`，都带 `aria-hidden="true"` 与 `data-part-spacer`）。滚动容器取宿主最近的 `overflow-y: auto|scroll` 祖先，没有时用文档滚动；滚动与容器尺寸变化时重算范围，范围不变时不重新渲染。行高必须固定；不写 `virtual` 的模板仍渲染全部行。

## 数据资源与表单字段

part 声明了 `behavior.resource`、蓝图在对应 prop 上写了 `{ $resource }` 时，组件提交后会订阅这个资源，卸载时释放；快照（`status`、`data`、`error`、`refreshing`、`page`）作为该 prop 交给组件。当前状态在 `behavior.resource.slots` 里映射了插槽、且蓝图填了内容时，显示插槽内容代替组件；这些状态插槽不会作为子节点传给组件。第一帧还没有订阅时按 `loading` 显示。节点根元素带 `data-resource-status`（当前状态）和 `aria-busy="true"`（加载或刷新中），组件要转发 `ref` 才能写上。模板宿主同时绑定了资源且没有写 `rows` 时，行取自快照的 `data`（或 `data.items`），只在 `ready` 时渲染；参数变化后，新数据到达前保留旧行。

part 声明了 `behavior.field`、值 prop 绑定了 `$state` 时，字段的变更事件先把新值写进该路径，再执行蓝图里的订阅。组件回调事件走映射表里的回调；DOM 事件（例如 `input`）在根元素上监听。模板行内的字段不回写。

## 请求层

请求层的读取、缓存与请求都在宿主和资源引擎里（见 [part-host 使用手册的请求层一节](../part-host/USEGUIDE.md)）。渲染器在两处接入：资源引擎与其他插件经 `reactProviders` 提交的根提供者（下一节），以及 `query: { mode: 'suspense' }` 的挂起读取与 `suspense@1` 边界（再下一节）。

## 根提供者

引擎插件和应用插件可以在插件体里写 `reactProviders: [{ id, order, component }]`，要求渲染器把一个 Provider 包在每个挂载的根上，例如 TanStack Query 适配包借此挂上 `QueryClientProvider`，手写部件里的 `useQuery` 因此和元数据资源用同一个客户端。`order` 取 `@migaia/part-contract` 的 `ProviderLayer`（`client`、`context`、`engine`、`devtools`）：同一层按注册顺序，`client` 在最外层，`devtools` 在最里层。类型是 `IReactProviderDefinition`。

每个挂载从外到内的顺序：

1. `StrictMode`（选项 `strictMode` 为真时）；
2. 插件的 `reactProviders`，按上面的分层；
3. 选项 `providers`，数组第一项在最外层；
4. 蓝图渲染出的树。

应用 Provider 在插件 Provider 里面，所以应用 Provider 自己也能用到引擎的客户端。

来自 `remote:` 插件的提供者不会被挂上：渲染器对每个这样的提供者经 `onError` 报一次 `PROVIDER_FORBIDDEN`（报告，不抛出），其他提供者照常生效。Provider 是可以读到令牌、客户端等对象的代码，只允许应用装配的插件提交。

**重新挂载的代价。** 装上、换掉或卸下带 `reactProviders` 的插件时，渲染器重新包裹每个挂载的根。包裹层数变了，根以下的元素类型也就变了，React 会把整棵树卸载再挂载一遍：组件自己的状态（输入框里没提交的内容、展开状态、滚动位置等）不保留，资源读取按各引擎的缓存规则重新订阅。所以引擎插件应在启动时装好，不要在用户操作中途切换。只改动选项 `providers` 走 `host.configure`，同样会重建挂载（见[选项一览](#选项一览)）。

## 挂起读取与 `suspense@1`

资源绑定写 `query: { mode: 'suspense' }` 时，节点在数据就绪前不渲染组件，而是挂起到最近的 `suspense@1` 边界，边界显示自己的 `fallback` 插槽；数据到达后组件直接拿到 `ready` 快照，从不收到 `loading` 快照，也不显示该节点的 `loading` 插槽。读取失败且没有旧数据时，错误交给该节点的错误边界（报 `RENDER_FAILED`，原错误在 `cause`），显示 `errorFallback`。`suspense@1` 由本插件提供，不需要再登记。

```json
{
  "tag": "suspense@1",
  "id": "orders",
  "facets": {
    "props": { "resetOnRetry": true },
    "slots": { "fallback": [{ "tag": "spinner@1", "id": "wait" }] }
  },
  "children": [
    {
      "tag": "table@1",
      "id": "list",
      "facets": { "props": { "source": { "$resource": "shop.orders@1", "query": { "mode": "suspense" } } } }
    }
  ]
}
```

`errorFallback` 收到的 `retry()` 清除节点的失败状态并重新渲染它：

- 边界写了 `resetOnRetry: true`（对应 TanStack Query 的 `QueryErrorResetBoundary`）时，失败的那次读取会重新执行：边界先显示 `fallback`，读取结束后显示数据；如果又失败，再次显示 `errorFallback` 并再报一次 `RENDER_FAILED`。
- 没写 `resetOnRetry` 时，`retry()` 只重新渲染，缓存里的错误还在，节点马上再次失败，不会发出新的请求。这与 TanStack Query 不包 `QueryErrorResetBoundary` 时一致。

```tsx
function NodeError(props: IErrorFallbackProps) {
  return (
    <div role="alert">
      加载失败 <button onClick={props.retry}>重试</button>
    </div>
  )
}
```

重试时渲染器调用该节点资源观察的 `reset()`：宿主经当前引擎重置这一个条目（与平台效果 `query.reset@1` 相同，只作用于该绑定的条目），丢掉缓存的错误并重新读取，在内置引擎、TanStack 和 ahooks 引擎上都走各自的重置规则；挂起期间重复渲染（例如 `StrictMode`）只发一次请求。挂起读取在首次提交前就开始，提交时沿用这次读取，不会读两次。

## 由状态派生 aria

part 声明 `aria: { expanded: { fromState: 'expanded' } }` 后，渲染器追踪读取对应状态路径。状态变化时只有这个节点重渲，并在提交期改写它的 `aria-expanded`。

## 布局

项目装上 `@migaia/part-layouts` 的 `layoutsPlugin()` 后，蓝图根可以直接写 `nav-content@1` 等布局。布局 part 没有 React 绑定时由本包渲染：

- 布局根是一个 `div`，每个区域按地标渲染成 `header`、`nav`、`main`、`aside`、`footer` 或 `section`，里面是该区域插槽的内容。
- 可调区域旁边有一个分隔条，可折叠区域有一个以区域标签为文字的开关按钮（未折叠时隐藏）。
- 最外层布局的第一个子元素是“跳到主内容”链接，文字取蓝图 `props.skipLabel`，默认 `Skip to main content`；按下后焦点移到 `main`。
- 嵌在另一个布局区域里的布局是内层布局：它的 `main` 区域渲染成 `div`，也不渲染跳转链接，所以整页只有一个 `main` 地标。

拖动、折叠、F6 等行为都由 DOM 插件完成。如果给布局 part 绑定了自己的组件，它就按普通 part 渲染，布局行为由那个组件负责。

## 在组件里取得宿主

绑定的组件在渲染中调用 `usePartHost()`，得到当前挂载所属的宿主。宿主对象在插件替换前后是同一个，所以可以放进 effect 的依赖：

```tsx
import { usePartHost } from '@migaia/part-plugin-react'
import { useLayoutEffect, useRef } from 'react'

function Embed(props: { readonly blueprint: string }) {
  const host = usePartHost()
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const handle = host.mount(container.current, props.blueprint)
    return () => handle.unmount()
  }, [host, props.blueprint])
  return <div ref={container} />
}
```

路由插件的出口就是这样挂载页面蓝图的。读写状态用 `host.state`，追踪读取可以配合 `@migaia/store-react` 的 `useTracked`。

## 离场动画

节点的 `motion` 声明了 `exit` 时，它从列表或插槽里被移除后不会立刻消失：渲染器把它留在原来的位置，调用 dom 插件的 `motion.play(address, element, 'exit')`，等动画结束再真正卸载。

- 最长等待时间是 dom 插件的选项 `motion.exitTimeoutMs`（默认 1000 毫秒），动画没结束也会在超时后卸载。
- 离场中的节点如果又回到列表（同一个键），就恢复成普通节点，不会重复挂载。
- 合并新旧子节点列表只遍历一遍，耗时与子节点数量成正比。
- `enter` 在节点第一次提交时播放；`hover`、`press`、`visible`、`state` 由 dom 插件在提交时接上的监听触发。

## 故障隔离

每个节点包在错误边界里。未绑定的 part 报 `BINDING_MISSING`，渲染抛错报 `RENDER_FAILED`（原错误在 `cause`），每次失败经宿主 `onError` 报告一次，只影响该节点及其子树。出错的位置默认什么也不显示；设置选项 `errorFallback` 后显示这个组件，组件可以调用 `retry()` 重新渲染该节点（挂起读取的重试见[挂起读取与 `suspense@1`](#挂起读取与-suspense1)）。

## 节点错误边界（`boundary` 层）

想在元数据里决定失败时显示什么，给节点加 `boundary` 层：子树渲染失败时显示回退片段，原错误以来源 `boundary` 报告一次（未声明 `boundary` 的节点仍按上节以 `render` 报告并用 `errorFallback`）。

```json
{ "tag": "card@1", "id": "orders",
  "boundary": {
    "fallback": { "fragment": "error-card@1", "props": { "title": "订单加载失败" } },
    "resetOn": [{ "$route": "path" }] },
  "children": [ ... ] }
```

- 回退片段里 `$error` 读该边界捕获的错误摘要（`message`、`code`、`source`，不含 `stack`），`$prop.boundary` 是边界节点地址；`error`、`boundary` 是保留参数名，`props` 里的其余参数照常传入。
- 平台效果 `part.boundary.reset@1 { address? }` 重置最近的边界（或指定地址的边界），子树重新挂载；放在回退片段的“重试”按钮上即可。
- `resetOn` 列出值引用，任一值变化时自动重置一次。自动重置后 10 秒内再失败 3 次，报告一次 `BOUNDARY_RESET_LOOP` 并停止自动重置；手动重置后计数清零。
- 回退片段自己失败时改显示 `errorFallback`，报告一次 `BOUNDARY_FALLBACK_FAILED`（片段自身的失败在 `cause`）。
- 边界只管渲染失败；点击等事件效果的失败进入订阅的 `catch`，未处理时以来源 `effect` 报告。

## 条件渲染与文档标题

节点带 `when` 时，渲染器按条件（经 `host.state.resolve` 跟踪）创建或卸下它的子树。每个挂载登记给 dom 的文档集成，最后挂载的蓝图决定 `document.title`。

## 用户可收起区域

布局的 `collapsible: true` 区域渲染一个收起按钮（属性 `data-part-collapse=<区域名>`，带 `aria-expanded`、`aria-controls`）。点击发出组件事件 `layout-collapse`（常量 `LAYOUT_COLLAPSE_EVENT`，来自 `@migaia/part-contract`），详情 `{ region, collapsed }`；布局是受控的，蓝图把它写回节点的 `collapsed` prop（如绑定到一个内存命名空间 `{ $state: 'ui.collapsed' }`，写入路径 `['ui', 'collapsed', { $event: 'region' }]`）。收起的区域不占宽度、不可聚焦（`inert`），按钮请求的展开完成后焦点移进区域。

## 可取消的组件事件

部件声明 `kind: 'component'`、`cancelable: true` 的事件时，回调同步返回 `false` 表示订阅带 `prevent@1`（已取消），否则返回 `true`；分派照常异步进行。组件据此对原事件调用 `preventDefault()`。

## Hook 与部件状态

节点的 `hooks` 层按顺序列出 hook，渲染器在部件组件内逐个调用。结果用 `$hook` 读，事件用 `hook:<as>.<event>` 订阅，动作用 `part.hook.call@1` 调用：

```json
{
  "tag": "button@1",
  "id": "save",
  "hooks": [
    { "as": "tr", "use": "react.transition@1" },
    { "as": "open", "use": "react.state@1", "args": { "initial": false } }
  ],
  "state": { "reducer": "app.counter@1", "initial": { "count": 0 } },
  "facets": {
    "props": { "busy": { "$hook": "tr", "path": "pending" } },
    "events": {
      "click": {
        "transition": "tr",
        "handler": "api.save@1",
        "then": [{ "handler": "part.dispatch@1", "args": { "type": "add", "payload": 1 } }]
      }
    }
  }
}
```

安装：

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), reactPartState(), app]
})
```

`reactPartState()` 必须与 `reactPlugin` 一起装。没有它时 `part` 状态由宿主的缺省存储持有：`state`、`defineReducer`、`part.dispatch@1` 照常工作，但订阅的 `transition` 退回普通链（阻塞更新），宿主报告一次 `TRANSITION_UNSUPPORTED`。

React 后端的行为：

- 每个部件实例一条记录，状态在该实例的 `useReducer` 里；渲染读 React 当前渲染的状态，所以 transition、`useDeferredValue` 与 Suspense 都按 React 原样工作。
- 带 `transition: '<as>'` 的订阅，整条链作为该 `react.transition@1` 的一个异步 action 运行，`pending` 从链开始到链结束都为 `true`。只有这条链自己的写入进入 transition：同一时刻另一条没有 `transition` 的链写同一个实例，它的写入照常立即显示，不会被卷进正在进行的 transition。
- 渲染之外的读取（订阅链、推导、`host.state.read`、`host.partState.snapshot`、devtools 与 studio 的快照）读到“已提交的状态，加上按派发顺序应用的全部未提交 action”。React 先提交紧急更新、暂时跳过还在等待的 transition 更新时，这些读取仍包含被跳过的那一步；渲染要等 transition 提交后才显示它。
- 实例卸载时记录删除，已提交的值留在宿主状态里。

内置 hook 的读写：`react.state@1` 的 `$hook` 就是当前值，写入用 `{ "handler": "part.hook.call@1", "args": { "as": "open", "action": "set", "args": { "value": true } } }`（函数式更新写 `{ "updater": "<推导 id>" }`，两者不能同写）；`react.ref@1`、`react.callback@1` 的结果是 `{ handle }`，部件 props schema 标 `format: 'handle'` 的字段收到对应的 ref 或函数。hook 卸载后句柄随之删除，再用旧句柄名会报 `HANDLE_UNKNOWN`（part.host）。

### 状态补丁

`state.patch@1` 写 `part.*` 时，宿主把求值后的操作作为保留 action `patch` 交给 React 后端；后端与宿主的缺省后端用同一个纯函数 `applyStatePatch`，自定义 reducer 收不到 `patch`。带 `transition` 的订阅里，补丁和 `assign` 一样在 transition 内提交，输入框照常立即更新；链里步骤的 `schedule` 等待也算在 transition 内，`pending` 一直为 `true`。React 后端的补丁在 reducer 里同步完成，不让出主线程，大补丁靠 transition 保持输入响应。

## 表单 action

带 `form` 的节点挂载期间登记在 `host.forms`，因此链里的 `part.form.submit@1 { state }` 能找到它。部件描述写 `behavior: { semantics: { element: 'form' } }` 时，组件收到函数 `action` prop：

```tsx
function Form(props: { action?: (data: FormData) => Promise<void>; children?: ReactNode }) {
  return <form action={props.action}>{props.children}</form>
}
```

提交时 React 在 transition 里调用这个函数，渲染器：

1. 运行表单的 `form.effect`（与链中的 `part.form.submit@1` 走同一条路径：`<state>.run`、`saved`、`issues` 照常写入）；
2. 派发节点的 `submit` 事件，`$event` 是表单数据换成的普通对象（同名多值为数组，文件为 `{ name, size, type }`）。

两者都结束后提交才结束；在这期间表单里的 `react.formStatus@1` 读到 `{ pending: true, data, method }`（`action` 是函数时读作 `null`）。把提交交给 `react.actionState@1` 时，在 `submit` 订阅里写：

```json
{ "handler": "part.hook.call@1", "args": { "as": "save", "action": "dispatch", "args": { "payload": { "$event": "" } } } }
```

表单部件只经表单 action 收到 `submit`。不要再在它的绑定里用 `mapping.events` 映射 `submit`，否则事件会派发两次。规则 `react.form-submit-mapping`（error）会报告：部件描述 `behavior.semantics.element` 为 `'form'`、且绑定映射了 `submit` 的节点。

## context 命名空间

```ts
defineContextNamespace({ namespace: 'theme', context: ThemeContext })
```

`ThemeContext` 的 Provider 放在 `reactPlugin({ providers })` 里。`$state: 'theme.color'` 在渲染、链与推导中读同一个值：

- 首个挂载的第一次渲染就读到 Provider 的值（不会先读到 `undefined`）。
- 一个宿主有多个挂载时，值归最早挂载且仍在挂载中的那个：别的挂载的值保留但不显示；归属的挂载卸下后，由下一个最早的挂载接管。
- 命名空间只读，写入不报错也不生效。

## 错误码

source 为 `part.react`：`BINDING_MISSING`（普通 part 没有 React 绑定）、`PART_ELEMENT_MISSING`（默认 `ref` 方式下组件没有把元素交给 `ref`）、`PROVIDER_FORBIDDEN`（`remote:` 插件提交了 `reactProviders`，该提供者被排除）、`RENDER_FAILED`（组件渲染抛错，包括挂起读取失败）、`BOUNDARY_RESET_LOOP`（自动重置后边界反复失败，停止自动重置）、`BOUNDARY_FALLBACK_FAILED`（回退片段自身失败）。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式）。

```bash
pnpm --filter @migaia/part-plugin-react run fmt
pnpm --filter @migaia/part-plugin-react run lint
pnpm --filter @migaia/part-plugin-react run typecheck
pnpm --filter @migaia/part-plugin-react run test
```


## 在部件组件中使用 `useMessage`

在 React 部件实现内调用 `useMessage('ns:key', args)` 或 `const t = useMessages()` 获取随宿主语言更新的译文。
