# @migaia/part-plugin-react

part 宿主的 React 渲染插件：把解析后的蓝图渲染为 React 组件，并把现有 React 组件（例如 shadcn）包装成 part。`react` 与 `react-dom`（19.x）是 peer 依赖。

## 用法

```ts
import { definePart, definePartPlugin, createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { bindReactComponent, reactPlugin } from '@migaia/part-plugin-react'

const button = definePart({ id: 'button@1' })
const app = definePartPlugin({
  name: 'app',
  parts: [button],
  implementations: [bindReactComponent(button, Button)]
})

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin({ strictMode: true }), app] })
await host.ready()
await host.blueprint.load(blueprint)
host.mount(document.getElementById('root'), blueprint.id)
```

`reactPlugin(options)` 是插件工厂（插件名 `part-react`），装在 `domPlugin()` 之后。选项（节点出错时的替代组件、取元素方式、`createRoot` 选项、`StrictMode`、虚拟滚动的 overscan、外层 Provider）只改变运行时行为，不改变目录内容；逐项默认值见 [使用手册的“选项一览”](./USEGUIDE.md#选项一览)。真实项目里，`app` 这类往目录提交部件的插件放进 `defineProject`，入口装 `project.plugin()`。

## 绑定

`bindReactComponent(part, Component, mapping)` 的 `mapping` 可以声明：part props 到组件 props 的改名、slot 放进 `children` 还是具名 prop、组件回调对应的事件名（例如 `{ events: { valueChange: 'onValueChange' } }`）、根元素通过 `ref` 还是查询获得。绑定作为 `implementations` 登记到目录，对象身份保持不变。

## 渲染

- 每次挂载各用一个 React 根；状态变化只重渲读取了该状态的节点（复用 `@migaia/store-react` 的 `useTracked`）。
- 提交期依次调用 DOM 插件的 aria、样式、事件、焦点和层级。
- 声明了 `aria: { expanded: { fromState: 'expanded' } }` 的 part，渲染器按状态路径追踪读取，状态变化时只更新该属性。
- 模板宿主按 `rows` 每行渲染一次模板节点；行内所有节点的地址带 `@item:<键>`，`$item` 绑定读取当前行。行实例自己不挂监听，模板节点的事件由宿主元素统一委托；模板节点的样式规则也由宿主元素负责写入和移除。
- 组件自管的 part（`managedBy: 'component'`）在组件报告打开状态变化时（`states.openChange`），渲染器先把新值写回宿主状态，再派发事件。
- 布局 part（带 `behavior.layout`）没有绑定时由本包直接渲染：地标区域元素、分隔条、折叠开关和“跳到主内容”链接，行为交给 DOM 插件的 `layout.attach`。
- 每个节点有错误边界：未绑定的普通 part 报 `BINDING_MISSING`，渲染抛错报 `RENDER_FAILED`，只影响该节点；选项 `errorFallback` 可以在原位置显示一个替代组件。节点的 `boundary` 层在元数据里指定回退片段、`resetOn` 自动重置与 `part.boundary.reset@1` 手动重置（见 [节点错误边界](./USEGUIDE.md#节点错误边界boundary-层)）。
- 属性 schema 用 `x-part-refs: true` 标出的属性或字段，渲染时原样传给组件、不求值其中的值引用（如路由出口的 `loader.params`）。
- 节点声明了 `motion` 时，提交期把它接到 DOM 插件的动效上并播放 `enter`；声明了 `exit` 的节点被移除时先留在原位置播放离场动画，结束（或超时）后才真正移除。
- 绑定的组件在渲染中调用 `usePartHost()` 取得当前宿主，例如路由出口用它挂载另一份蓝图。

`when` 条件渲染、文档标题与可取消组件事件见 [使用手册](./USEGUIDE.md#条件渲染与文档标题)。

## 请求层

请求层（接口表、资源引擎、读取模式）在渲染器一侧的两处接入，宿主一侧见 [part-host 的请求层](../part-host/README.md)：

- 资源绑定写 `query: { mode: 'suspense' }` 时，节点在数据就绪前挂起到最近的 `suspense@1` 边界（本插件提供），边界显示 `fallback` 插槽；`errorFallback` 收到 `retry()`，边界写 `resetOnRetry: true` 时重试经资源引擎重置失败的条目（观察的 `reset()`，即该条目的 `query.reset@1`）并重新读取。见[使用手册](./USEGUIDE.md#挂起读取与-suspense1)。
- 插件体 `reactProviders` 提交的 Provider（例如 TanStack Query 的 `QueryClientProvider`）按 `ProviderLayer` 分层包在每个挂载的根上，位置在 `StrictMode` 里面、选项 `providers` 外面；插件变化时整棵树重新挂载。见[使用手册](./USEGUIDE.md#根提供者)。

## Hook、部件状态与表单

- 节点 `hooks` 层里的 hook 由本渲染器在部件组件内按书写顺序调用；渲染器同时登记 14 个内置 `react.*@1` hook（`reactHookDefinitions`），对应 React 19 的 `useState`、`useMemo`、`useCallback`、`useActionState`、`useTransition` 等。不是 JSON 的值（ref、函数）留在每个挂载的句柄表里，元数据只拿到句柄名。
- `reactPartState()` 是 React 部件状态后端，**必须和 `reactPlugin` 装在同一个插件列表里**：`plugins: [domPlugin(), reactPlugin(), reactPartState(), …]`。装上后，每个部件实例的 `part` 状态由该实例的 `useReducer` 持有，订阅的 `transition` 才是非阻塞的；不装时宿主用缺省后端，`transition` 订阅照常（阻塞）运行，并报告一次 `TRANSITION_UNSUPPORTED`。
- 带 `form` 的节点在挂载期间登记到 `host.forms`。部件描述写了 `behavior.semantics.element: 'form'` 时，组件收到函数 `action` prop，把它交给 `<form action>` 即可：提交时运行表单效果，并派发节点的 `submit` 事件（`$event` 是表单数据换成的普通对象），表单里的 `react.formStatus@1` 在提交期间读到 `pending: true`。
- `defineContextNamespace({ namespace, context })` 把一个 React context 变成只读状态命名空间，`$state: '<namespace>.<路径>'` 在渲染、订阅链和推导里都能读。

写法与保证见 [使用手册](./USEGUIDE.md#hook-与部件状态)。

状态补丁 `state.patch@1` 对 `part.*` 的写入以保留 action `patch` 进入 React 后端，与缺省后端共用 `applyStatePatch`，在 `transition` 内不阻塞输入。见 [使用手册](./USEGUIDE.md#状态补丁)。

## 页面 Agent

页面节点写了 `agent: { events, describe }` 时，生成的页面（生产构建也一样）在节点挂载期间调用 `useAgentTarget`，把节点地址、列表里的行号、部件、说明和每个声明事件的处理函数登记到共享的 Agent 登记表；卸载时撤销。Agent 执行动作时运行的就是用户按下时会运行的同一个处理函数。宿主用 `@migaia/part-runtime` 的 `PageAgent` 读页面快照、执行动作，授权与审计函数必须由宿主提供。

## 错误码（source `part.react`）

`BINDING_MISSING`、`PART_ELEMENT_MISSING`、`PROVIDER_FORBIDDEN`、`RENDER_FAILED`、`BOUNDARY_RESET_LOOP`、`BOUNDARY_FALLBACK_FAILED`。


## 国际化 Hook

- `useMessage(name, args?)` 与 `useMessages()` 在 React 部件组件内追踪读取当前宿主语言下的译文，语言或目录变化时仅重渲染该组件。
- 布局区域标签按 `labels` 覆盖 → `meta['part.i18n'].regions` 译文 → 字面 `label` 的顺序解析。
