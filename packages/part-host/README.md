# @migaia/part-host

part 平台的运行时宿主，建立在 `@migaia/plugin-host` 与 `@migaia/reactive` 之上：装配插件、装载蓝图、执行配置增强、维护作用域状态与推导、调度 effect，并通过渲染槽位交给渲染插件。它不依赖 DOM 或任何 UI 框架。

## 从这里开始

应用入口只写三步：创建宿主、等待就绪、挂载。插件一律以工厂调用的形式出现，项目自己的插件组成一个项目定义，由 `project.plugin()` 一次装入：

```ts
// partom.config.ts：往目录提交内容的插件都是项目成员
import { defineProject } from '@migaia/part-host'

export default defineProject({ name: 'orders', plugins: [routerPlugin(), ordersPlugin] })
```

```ts
// 客户端入口
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from '../partom.config.ts'

const host = await createPartHost({
  config: { router: { mode: 'history' } }, // 宿主级选项，按插件名
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready() // 等待每个声明了就绪条件的插件（例如远端首个版本装好）
host.mount(document.getElementById('app'), 'orders-page')
```

入口拿不到任何插件的 Feature，也不需要；需要等待的插件在定义里声明 `ready`，`host.ready()` 统一等待。一个插件的生效选项按“插件默认值 ← 宿主级 `config` ← 工厂参数 ← 项目参数”逐层覆盖，详见 [使用手册](./USEGUIDE.md#插件工厂与选项)。

不经过工厂的静态插件（`definePartPlugin`）仍然可用，适合没有选项的小插件和测试：

```ts
import { createPartHost, defineEffect, definePart, definePartPlugin } from '@migaia/part-host'

const plugin = definePartPlugin({
  name: 'orders',
  parts: [definePart({ id: 'button@1' })],
  effects: [defineEffect({ id: 'open-detail@1', run: (event, ctx) => ctx.state.write('page.detail', event.detail) })]
})

const host = await createPartHost({ plugins: [plugin] })
const { tree, issues } = await host.blueprint.load(blueprint)
```

`load` 先运行 authored 规则，再按 tag 执行增强器，最后运行 resolved 规则；有 error 时 `tree` 为 `undefined`。`patch` 接收 JSON Patch，只对受影响的地址重新增强。

解析后的节点带 `ariaStates`（aria 属性到状态路径）和模板宿主的 `template: { itemKey, items, node }`。`host.dispatch` 收到行实例地址（`…@item:<键>`）时使用静态节点的订阅，并把 `itemKey` 放进 effect 事件。

## 定义

- `definePart`：组件结构、行为配置组、事件、slot、style hooks。
- `defineEnhancer`：按 tag 的纯配置转换，顺序由 `after` 决定，成环在安装时拒绝。
- `defineDerive`：只由显式参数算出值的纯推导；参数由读取处求值，可以是异步的。
- `defineEffect`：事件订阅调用的副作用；同一 effect 按到达顺序串行，`ctx.dispatch` 只入队。
- `defineResource`：数据资源：参数、结果和命令 schema，加载函数、缓存键与失效标签；运行时由宿主的资源仓库管理异步状态。
- `defineHook`：节点 `hooks` 层可用的 hook（类型、参数、结果、事件、动作与渲染器侧的 `react` 函数）；宿主只保存结果表与动作表，不依赖 React。见 [使用手册](./USEGUIDE.md#节点-hook)。
- `defineReducer`、`definePartStateBackend`：部件实例 `part` 状态的 reducer 与可替换的状态后端；`part.dispatch@1` 派发 action。见 [使用手册](./USEGUIDE.md#部件状态后端)。

## 装配

- `definePartPluginFactory({ name, defaults, schema?, setup })`：定义插件工厂。调用工厂只记下参数，宿主安装时合并选项、校验、调用 `setup(options)` 生成插件内容；运行中用 `host.configure(name, patch)` 重新生成并替换。
- `definePluginGroup` 与 `defineProject`：一组一起安装、一起卸载的插件；项目定义还带只在开发环境安装的 `dev` 成员和 CLI 设置。
- `host.ready()`、`host.readiness()`：统一的就绪等待与每个插件的就绪状态。
- `kinds`、`extensions`、`catalog.byKind`、`catalog.providerOf`：插件声明新的定义种类、提交该种类的定义，以及按种类查目录。
- `assertOwner`：Feature 的登记方法用它核对宿主签发给插件的凭证。

## 接线

插件之间只通过 PH 的 `getFeature` 引用：`partCorePlugin.getFeature('catalog' | 'state' | 'effect' | 'diagnostics' | 'renderSlot' | …)`。渲染插件在安装时把工厂登记到 `renderSlot`；`host.mount(target, blueprintId)` 为每次挂载创建一个渲染实例。

运行期错误只经 `diagnostics` 报告一次，交给 `createPartHost({ onError })`。`dispose()` 幂等，返回 plugin-host 的释放结果。`host.blueprint.list()`、`document(id)`、`blueprintOf(address)` 读取已装入的蓝图，供编辑器等工具使用。

## 请求层

- `defineHttpApi` 与插件体 `httpApis`：接口写成数据表，读操作生成资源、写操作生成效果，请求由装配的传输发出；`defineRequestInterceptor` 按固定四个阶段处理请求，只在装配时登记。
- 资源引擎：`host.resources` 经当前引擎读写，`defineResourceEngine` 换成 TanStack Query、ahooks 等适配；`query` 块的核心选项在各引擎上含义相同。
- 读取模式 `default`、`suspense`、`infinite`；`host.resources.modeOf(binding)` 与观察的 `mode`、`settled()`、`reset()` 是渲染器挂起与重试用的接口。
- 平台查询资源 `query.fetching@1` 等 7 个、平台查询效果 19 个、生命周期事件 `query:*`、`mutation:*`、`request:*`（平台插件登记 `event-source` 种类与事件源，不依赖 dom 插件）。
- 核心 Feature `reactProviders`：渲染器读取各插件代的根提供者并订阅变化。

详见 [使用手册](./USEGUIDE.md#请求层接口表拦截器与资源引擎)。

## 编辑与运行时支持

目录变更订阅、卸载蓝图、订阅的 `when`/`args`/`into`/`then`/`catch`、默认安装的平台插件 `part:platform`（确认对话框、表单、读取与失效）、命令物料 `defineCommandMaterials` 与持久状态 `persist: 'local'`，见 [使用手册](./USEGUIDE.md#目录变更订阅)。

## 页面 Agent 声明

节点的 `agent: { events, describe }` 把列出的事件交给终端用户的 Agent。检查要求 `events` 是不重复的事件名列表，且每个事件在 `on` 里有步骤，`describe` 是文本或 `$t`；不符合时报告 `AGENT_EVENT_INVALID`。每个事件按步骤定级：调用效果或资源、改写 store、提交表单（含分支里的步骤）为 `write`，其余为 `ui`。关系图节点与 `graph_node` 带上这份声明。

## part 主版本与迁移

`definePart` 的 `major`（省略为 1）记录 props 结构的主版本；升主版本时，`migrations` 为每个旧主版本写一步声明式操作（`rename`、`remove`、`default`、`mapValue`、`renameEvent`），不执行项目代码。页面节点的 `partMajor`（省略为 1）记录写它时的主版本：落后报告 `PART_MAJOR_OUTDATED`，超出报告 `PART_MAJOR_UNKNOWN`，定义不合法报告 `PART_MIGRATION_INVALID`。`migrateProject` 把落后的节点逐步改写到当前主版本；只要被改写的节点没通过检查，就不返回任何页面，只返回失败地址。项目片段（`fragments/<id>.json`）与布局树（`defineLayout({ root })`）里的节点同样检查和迁移：片段按编辑器写法重写 JSON，布局只改写树字面量，其余源码不动；库与插件里的片段只读，不迁移。`defineHook` 也可写 `major` 与 `migrations`，操作作用于 `args`（不允许 `renameEvent`）；节点 `hooks` 条目的 `major`（省略为 1）记录写它时的主版本，地址为 `<节点地址>#hook:<as>`，对应 `HOOK_MAJOR_OUTDATED`、`HOOK_MAJOR_UNKNOWN`、`HOOK_MIGRATION_INVALID`。编辑器 `add-node` 插入的节点与 hook 条目自动写入当前主版本。`materialMajors(project)` 给出每个 part 与 hook 的当前主版本和落后用法数，素材中心显示这两个值。命令行用 `partom migrate [--write]`。

## 导出为普通代码

`ejectProject({ projectDir, outDir })` 把项目导出为普通的 React + Vite 项目：复制项目，在副本的 `src/.generated` 里生成生产代码与 `project-types.d.ts`，从 `src/main.tsx` 沿相对导入找出用到的源码，删掉其余文件（页面 JSON、`part.config.ts`、`part.project.json` 等蓝图文件因此消失）；再写编译好的 `src/app.css`、`index.html`、`vite.config.ts`、`tsconfig.json`，以及列出已安装版本的 `package.json`。store、推导、effect、资源、消息和自有 part 的源码原样保留；生成代码仍从 npm 引用 `@migaia/part-runtime` 与插件运行时。导出的生成模块必须与原项目的生产生成逐字相同，否则报 `EJECT_OUTPUT_DIVERGED`。输出目录非空报 `EJECT_OUT_NOT_EMPTY`，项目有错误报 `METADATA_PROBLEMS`，两者都不写文件；保留的文件以相对路径导入项目外的文件报 `EJECT_IMPORT_OUTSIDE`，包的版本找不到报 `EJECT_DEPENDENCY_UNRESOLVED`，这时删除已写的输出。命令行用 `partom eject --out <dir>`。

## 流程与 Feature 提供方

`defineFlow`（`flows/<id>.ts`）写下流程框架：`start` 起始步骤、`steps` 中每一步需要的 Feature（`features`）与迁移（`next: [{ to, when? }]`，`when` 是 derive id，按顺序取第一条成立的）。插件在 `features: { 名称: { modulePath, exportName } }` 里提供 Feature；项目内插件写成 `plugins: ['./plugins/<名称>']`。流程需要的 Feature 全部被提供时启用；`flowStatus(project, unit)` 返回 `{ enabled, missing: [{ step, feature }] }`，图谱的 `flow:<id>` 节点带同样信息，编辑器的检查器显示“缺少的能力”。未启用是状态，不是检查错误；流程写错（没有步骤、目标或条件不存在、Feature 重复）报告 `FLOW_INVALID`。effect 声明的 Feature 由生成代码从提供方导入，放进 `ctx.features`；没有提供方时报告警告 `FEATURE_NOT_PROVIDED`。本版只做框架，不含执行引擎。

## 切片更新与效果调度

- 平台效果 `state.patch@1`：有序的 `set`、`merge`、`remove`、`insert`、`move` 操作，数组元素按 `match: { key, value }` 定位，整个列表一次事务、只写一次、只通知一次；按旧值算新值用同步推导的保留参数 `previous`。纯函数 `applyStatePatch` 是结构共享的唯一实现。
- `defineStateStore` 的 `actions`：每个动作登记为效果 `store.<命名空间>.<动作名>@1`。
- 步骤的 `schedule`（`sync`、`microtask`、`task`、`frame`、`idle`、`yield`）与调度服务 `part:scheduler`（`IPartScheduler`、`defineScheduler`；缺省实现不依赖浏览器，浏览器实现在 `@migaia/part-plugin-dom`）。

详见 [使用手册](./USEGUIDE.md#切片更新statepatch1)。

## 全局错误

宿主唯一的错误出口给每次报告标上来源与地址，`onError(error, { source, address })` 接上报服务；元数据订阅平台事件 `part:error` 显示提示（只分派给已挂载的根蓝图，每秒至多 20 次）。插件可以用 `host.resources.setData` 把自己的状态直接推给资源读取方。见 [使用手册](./USEGUIDE.md#全局错误出口与-parterror)。

## 错误码（source `part.host`）

`ERROR_EVENTS_DROPPED`、`BOUNDARY_RENDERER_UNSUPPORTED`、`ROUTER_ENGINE_CONFLICT`、`CATALOG_CONFLICT`、`ENHANCER_CYCLE`、`ENHANCER_MUTATED_INPUT`、`DERIVE_ASYNC_UNDECLARED`、`DERIVE_ARGS_INVALID`、`EFFECT_FAILED`、`RENDERER_MISSING`、`RENDERER_DUPLICATE`、`HOST_DISPOSED`、`BLUEPRINT_UNKNOWN`、`MODIFIER_PLACEMENT_MISMATCH`、`RESOURCE_UNKNOWN`、`RESOURCE_COMMAND_UNKNOWN`、`MODEL_UNKNOWN`、`ARGS_INVALID`、`EFFECT_FORBIDDEN`、`EFFECT_ISOLATION_UNAVAILABLE`、`STATE_STORE_INVALID`、`STATE_NAMESPACE_UNKNOWN`、`STATE_STORE_CONFLICT`、`STATE_STORE_CREATE_FAILED`、`STATE_STORE_READ_FAILED`、`STATE_STORE_WRITE_FAILED`、`STATE_EQUALS_FAILED`、`STATE_STORE_DISPOSE_FAILED`、`STATE_STORE_ROLLBACK_FAILED`、`PLUGIN_OPTIONS_INVALID`、`PLUGIN_GROUP_CONFLICT`、`HOST_NOT_READY`、`HOST_READY_TIMEOUT`、`PLUGIN_READY_FAILED`、`KIND_CONFLICT`、`OWNER_INVALID`、`PROJECT_PARAMS_UNKNOWN`、`DEFINITION_DUPLICATE`、`CATALOG_LISTENER_FAILED`、`BLUEPRINT_UNLOAD_FAILED`、`DIALOG_UNAVAILABLE`、`FORM_NOT_MOUNTED`、`STATE_PERSIST_FAILED`、`COMMAND_DESCRIPTOR_SKIPPED`、`CHAIN_STEP_FAILED`、`INTO_WRITE_FAILED`、`ARGS_MERGE_SKIPPED`、`COMMAND_INPUT_INVALID`，以及 hook 与部件状态的 `HOOK_ASYNC_UNDECLARED`、`HOOK_ARGS_INVALID`、`HOOK_FAILED`、`HOOK_EVENT_UNKNOWN`、`HOOK_ACTION_UNKNOWN`、`HOOK_NOT_MOUNTED`、`HOOK_RENDERER_UNSUPPORTED`、`SUBSCRIPTION_QUEUE_FULL`、`STATE_BACKEND_CONFLICT`、`STATE_REDUCER_FAILED`、`TRANSITION_UNSUPPORTED`、`HANDLE_UNKNOWN`，以及切片更新与调度的 `STATE_PATCH_INVALID`、`STATE_PATCH_TARGET_MISSING`、`STATE_PATCH_FAILED`、`STATE_STORE_ACTION_INVALID`、`STATE_STORE_ACTION_FAILED`、`SCHEDULER_CONFLICT`、`SCHEDULE_FALLBACK`。各码的含义见 [使用手册](./USEGUIDE.md#错误码)。插件安装期间的错误由 plugin-host 包装为 `PLUGIN_INSTALL_FAILED`，原错误在 `cause`。


## 国际化运行时（i18n）

- `defineMessages({ namespace, default, locales, errors? })` 声明按命名空间、按语言的内联或懒加载消息目录与宿主级错误映射表；在 `definePartPlugin({ messages })` 中登记。
- `defineLocales({ default, supported, detect?, persist? })` 声明宿主支持的语言、缺省语言与可选本地持久化（`i18n.locale`）；在 `definePartPlugin({ locales })` 中登记。
- `host.i18n` 与 `ctx.i18n` 提供 `locale()`、`requested()`、`supported()`、`setLocale(tag, signal?)`、`t(name, args?)`、`load(namespace, locale)`、`namespaces()`。
- 平台效果 `part.locale.set@1` 预加载目录后切换语言（不重挂载）；平台推导 `part.i18n.error@1` 按原因链由内向外匹配调用处 `keys` 与宿主错误表，未命中时回退到 `fallback`。
