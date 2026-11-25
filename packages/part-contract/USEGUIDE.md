# `@migaia/part-contract` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。本包只有纯数据与纯函数，下面的示例在 Node、Bun、浏览器中都能运行。

## 按场景查找

| 你遇到的问题                           | API                                 | 看这一节                                                       |
| -------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| 编辑器保存前确认蓝图结构合法           | `parseBlueprint`                    | [保存前确认蓝图结构合法](#保存前确认蓝图结构合法)              |
| 在服务端和编辑器里给出同一份问题清单   | `createRuleEngine`、`builtinRules`  | [在任何环境给出同一份问题清单](#在任何环境给出同一份问题清单)  |
| 声明数据模型、资源绑定与表单字段       | `defineModel`、`checkModels`        | [声明数据模型、资源绑定与表单字段](#声明数据模型资源绑定与表单字段) |
| 把团队约定写成规则                     | `defineRule`                        | [把团队约定写成规则](#把团队约定写成规则)                      |
| 从地址找到节点，包括列表行             | `createAddressIndex`、`resolveAddress` | [从地址找到节点](#从地址找到节点)                           |
| 用 zod 定义参数，同时得到 JSON Schema  | `toCatalogSchema`、`assertNoTransform` | [用校验库定义参数](#用校验库定义参数)                       |
| 发布版本前生成快照、比对客户端能力、合并草稿 | `collectDefinitions`、`checkDelivery`、`mergeBlueprint` | [发布、下发与合并](#发布下发与合并) |

## 保存前确认蓝图结构合法

蓝图是 JSON。`parseBlueprint` 检查结构（`id`、`version`、每个节点的 `tag`、`facets`、`children`、`template`），并检查同一父节点下没有重复地址；通过后返回深度冻结的副本，失败抛 `BLUEPRINT_INVALID` 或 `ADDRESS_DUPLICATE`。它不查目录，所以不知道 tag 是否存在；那是规则的工作。

```ts
import { parseBlueprint } from '@migaia/part-contract'

const blueprint = parseBlueprint({
  id: 'orders',
  version: 1,
  root: {
    tag: 'page@1',
    id: 'orders',
    children: [
      { tag: 'button@1', id: 'refresh', facets: { events: { click: { handler: 'reload@1' } } } }
    ]
  }
})
```

## 在任何环境给出同一份问题清单

规则引擎接收规则列表和目录视图。目录视图只有三个方法：`get(id)` 返回描述符，`majors(name)` 返回可用的主版本，`writesFor(tag)` 返回增强器声明会写入的字段。宿主、CLI 和编辑器都实现这个视图，所以它们看到的问题相同。

```ts
import { createRuleEngine } from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

const engine = createRuleEngine({ rules: builtinRules, catalog })
for (const issue of engine.run('authored', blueprint))
  console.log(issue.severity, issue.rule, issue.address, issue.path)
```

`authored` 检查原始蓝图，`resolved` 检查增强后的蓝图。`authored` 阶段把增强器 `writes` 声明的字段当作已提供，所以“必填 prop 由增强器补上”不会误报。一条规则抛错时，引擎记一条 `RULE_FAILED` 问题，原错误在 `cause` 上，其他规则照常运行。

内置 37 条规则覆盖 html、aria、slot、catalog、style、event、flow、behavior、layout、resource、field、security。例如：

- `event.modifier-exists`、`event.modifier-kind`、`event.modifier-placement`、`event.modifier-duplicate`：引用的修饰符必须在目录中；修饰符必须声明了所订阅的事件种类（组件回调不接受修饰符）；一个订阅至多一个改变监听位置的修饰符，模板行上一个都不行；同一订阅中同一 id 只能出现一次。
- 片段：`expandFragments(blueprint, catalog)` 把 tag 指向片段的节点替换为片段子树，用使用点的 props 代入 `{ $prop }`，把插槽填充放到 `{ $slot }` 位置；插槽节点保留作者写的地址 `<使用点>/slot.<名>/<段>`。它报告 `fragment.prop-missing` 与 `fragment.slot-unknown`，并抛出 `FRAGMENT_CYCLE`、`FRAGMENT_TOO_DEEP`（16 层）与 `FRAGMENT_TOO_LARGE`（10000 个节点）。
- 来源分类：`StateSource` 固定四类 `context`、`signals`、`props`、`resource`。`page`、`section` 与 `$route` 是 `context`，`part` 是 `signals`，`$prop`、`$item` 是 `props`，`$resource` 是 `resource`；外部 store 在登记时声明 `context` 或 `signals`（`IStoreDescriptor.source`）。`referenceSource(ref, stores)` 给出一个值引用的分类。规则 `state.source-write` 检查订阅的 `into` 与 `part.set-state@1` 的字面路径：`props`、`resource` 只读；`signals` 只能写本部件地址下的路径（`<命名空间>.<地址>`）；`context` 的写入照旧由效果的 `state` 授权决定。
- `behavior.no-zindex`：蓝图不能直接写 `z-index`，层级由 `behavior.layer` 决定。
- `layout.single-main`、`layout.region-unknown`、`layout.size-range`：一份蓝图只能有一个最外层布局（嵌在别的布局区域里的布局不算），因为只有最外层布局的 `main` 区域会成为页面的 `main` 地标；蓝图只能往布局已有的区域里放内容；`props.sizes` 只能给可调区域设初始宽度，且必须在该区域的 `min`、`max` 之间。

## 声明布局

布局是带 `behavior.layout` 的 part。区域就是插槽，蓝图用 `facets.slots.<区域名>` 往里放内容。每个区域声明地标（决定渲染成 `header`、`nav`、`main`、`aside`、`footer` 还是 `section`，对应表是 `LandmarkElement`）、可选的尺寸、是否可拖动调宽、容器窄于多少像素时折叠成抽屉。

```ts
const layout = {
  direction: 'row',
  regions: [
    { name: 'nav', landmark: 'navigation', label: 'Main navigation', resizable: true,
      size: { default: 240, min: 160, max: 480 }, collapseBelow: 720 },
    { name: 'content', landmark: 'main' }
  ]
}
```

`validateDescriptor` 会拒绝以下声明并抛 `DESCRIPTOR_INVALID`：区域重名、`main` 不是恰好一个、可调区域没有像素默认值或 `min`/`max`、默认值不在范围内、`main` 可折叠、可折叠区域没有 `label`、同一地标出现多次而某个区域没有 `label`。蓝图里的布局节点可以用 `LayoutProp` 列出的三个 props：`sizes`（可调区域的初始宽度）、`labels`（覆盖区域标签，用于本地化）、`skipLabel`（“跳到主内容”链接的文字）。

## 声明数据模型、资源绑定与表单字段

`defineModel` 声明与后端无关的数据模型：字段 schema（Standard Schema，目录里存它的 JSON Schema，也可以用 `jsonSchema` 直接给出）、主键 `key`、字段的展示提示 `display`（标签、`ModelFieldFormat` 中的格式、枚举文案）和到其他模型的关系 `relations`。主键、提示和关系里写的字段必须在 schema 的 `properties` 中，否则抛 `DESCRIPTOR_INVALID`。

```ts
const order = defineModel({
  id: 'order@1',
  schema: z.object({ id: z.string(), customer: z.string().min(1), status: z.enum(['open', 'closed']) }),
  key: ['id'],
  display: { status: { format: 'enum', enumLabels: { open: '处理中', closed: '已完成' } } }
})
```

part 用 `behavior.resource = { prop, slots }` 声明哪个 prop 接收数据资源的快照（`IResourceSnapshot`：`status` 取 `ResourceStatus` 中的值，另有 `data`、`error`、`refreshing`、`page`），以及加载中、空、出错时分别显示哪个插槽。蓝图在这个 prop 上写 `{ $resource: 'orders@1', params: { status: { $state: 'page.status' } } }`。表单控件用 `behavior.field = { value, change, read }` 声明字段协议：值 prop、变更事件和取值方式（`FieldRead`），渲染器据此把输入写回绑定的状态。

规则 `resource.bind-target`、`resource.bind-prop`、`resource.params` 检查资源绑定的 id、位置和字面量参数，`field.value-bound` 在字段的值没有绑定状态时给出警告；绑定在 `params` 里的状态路径与推导同样受 `flow.bind-path`、`flow.scope`、`catalog.id-exists` 检查。`checkModels(catalog)` 检查模型关系指向的模型是否存在，`partom doctor` 每次运行会调用一次。

## 把团队约定写成规则

规则是纯函数。`context.provided(node, 'props.label')` 只在 `authored` 阶段、且增强器在 `writes` 里声明了这个字段时为真，所以规则要自己先看蓝图里有没有写这个值。`scope: 'part'` 时对每个匹配 `targets` 的节点运行一次，`scope: 'blueprint'` 时整个蓝图运行一次。`report` 的 `messageKey` 是稳定键，界面再把它翻译成文字。

```ts
import { defineRule } from '@migaia/part-contract'

export const buttonNeedsLabel = defineRule({
  id: 'orders.button-label',
  targets: ['button'],
  scope: 'part',
  phase: ['authored', 'resolved'],
  severity: 'error',
  check(context) {
    const node = context.node!
    if (node.facets?.props?.label === undefined && !context.provided(node, 'props.label'))
      context.report({
        address: context.address!,
        facet: 'props',
        path: 'label',
        messageKey: 'orders.button-label'
      })
  }
})
```

通过 `definePartPlugin({ rules: [buttonNeedsLabel] })` 交给宿主后，宿主装载、`partom doctor` 和编辑器都会运行它。

## 从地址找到节点

地址是问题、事件和样式共用的定位方式。有 `id` 的节点用 `id` 作地址段，否则用 tag 名；同级同名节点加 `#序号`；slot 成员加 `slot.<名称>` 段。列表行实例在模板节点地址后加 `@item:<行键>`，行键中的 `% / # @ .` 会被百分号编码。

```ts
import { createAddressIndex, parseAddress, resolveAddress } from '@migaia/part-contract'

const index = createAddressIndex(blueprint)
const hit = resolveAddress(index, 'orders/rows/item@item:a%2Fb')
// hit.node 是模板节点，hit.itemKey === 'a/b'
parseAddress('orders/rows/item@item:a%2Fb') // { segments: ['orders', 'rows', 'item'], itemKey: 'a/b' }
```

模板宿主这样声明列表：

```json
{
  "tag": "list@1",
  "id": "rows",
  "template": {
    "itemKey": "id",
    "items": { "$state": "page.rows" },
    "node": { "tag": "item@1", "id": "item", "facets": { "props": { "label": { "$item": "name" } } } }
  }
}
```

## 用校验库定义参数

增强器、推导和资源的参数可以用任何实现了 Standard Schema v1 的库定义。`toCatalogSchema` 读取库提供的 JSON Schema 写入目录，没有 JSON Schema 能力的库必须同时传入手写的 JSON Schema，否则抛 `SCHEMA_NOT_SERIALIZABLE`。`assertNoTransform` 拒绝会改写值的 schema（例如 `z.string().transform(...)`），抛 `SCHEMA_TRANSFORMS`，因为远端传来的参数必须原样通过校验。

```ts
import { assertNoTransform, toCatalogSchema, validateArgs } from '@migaia/part-contract'
import { z } from 'zod'

const args = z.object({ pageSize: z.number().int().min(1) })
assertNoTransform(args)
const jsonSchema = toCatalogSchema(args)
await validateArgs(args, { pageSize: 20 }) // 不合法时以 ARGS_INVALID 拒绝，问题列表在 cause 上
```

## 发布、下发与合并

阶段 4 的发布链路（目录服务、`partom build`/`pull`、客户端下发插件、编辑器）共用这里的数据形状与纯函数，不各写一份。

- **快照与版本标识。** `IPartSnapshot` 含锁定文件 `lock`、蓝图与被引用定义的描述符。`collectDefinitions(blueprints, catalog)` 给出蓝图引用的全部定义 id（节点 tag、片段、事件 handler 与修饰器、`$derive`、`$resource`、模型关系、作用于这些 part 的增强器），每个只出现一次。版本由 `snapshot.json` 原字节的 `hashBytes` 标识，各方对同一字节算出同一值；`parseSnapshot(bytes)` 校验形状，失败抛 `SNAPSHOT_INVALID`，`cause.pointer` 指出第一处问题。
- **远端模块名。** `IRemoteModuleRef.name` 是模块源文件相对远端模块根目录的路径，跨版本稳定。`isModuleName` 拒绝 `..`、`.`、绝对路径与非 `.ts`/`.tsx` 名字，服务端与 CLI 写文件前都用它。
- **下发校验。** `checkDelivery(snapshot, manifest)` 列出客户端构建与远端模块都不提供的定义 id（全部列出，不只第一个）。
- **合并与审计。** `mergeBlueprint(base, ours, theirs)` 按地址和配置组三方合并；两方改成不同值、删除对方改过的节点、子节点顺序不同时记冲突并保留 `ours`。`auditTargets(before, after)` 给出变化的地址与配置组。
- **JSON Patch。** `applyPatch` 支持 `add`、`remove`、`replace` 与 `move`，其他操作整体拒绝（`PATCH_OP_UNSUPPORTED`），不写入任何位置。
- **蓝图里不放密钥。** 内置规则 `security.secret` 对配置值中的私钥头、云服务密钥形状与 `password`/`secret`/`token`/`apiKey` 字面量报 error，问题里不回显原值。
- **预算与虚拟滚动字段。** 描述符可写 `budget: { size, render }`（字节、毫秒），模板可写 `virtual: { itemHeight, overscan }`；检查由 `partom` 与 React 渲染器执行。

## 编辑提示

描述上的 `editor` 只接受十三个键：`variants`、`order`、`defaults`、`result`、`commands`、`category`、`subcategory`、`icon`、`keywords`、`examples`、`controls`、`drop`、`preview`。写别的键、或者键的值形状不对，`validateDescriptor` 会以 `DESCRIPTOR_INVALID` 拒绝，消息里带出键名；插件自己的编辑信息请放进带命名空间的 `meta`。

```ts
import { materialCategoryOf, validateDescriptor } from '@migaia/part-contract'

const button = validateDescriptor({
  kind: 'part',
  id: 'button@1',
  args: { type: 'object', properties: { label: { type: 'string' } } },
  editor: {
    category: 'component',
    keywords: ['按钮'],
    controls: { label: { control: 'text' } },
    examples: [{ title: '确认', node: { tag: 'button@1', facets: { props: { label: '确认' } } } }]
  }
})
materialCategoryOf(button) // 'component'
```

`MaterialCategory`、`DropTarget`、`CATEGORY_DROP_TARGETS`、`BuiltinKind`、`FacetName`、`NodeLayer` 是编辑器分组与放置的唯一取值表，编辑器不需要自己再抄一份。

## 命令

命令定义在子入口 `@migaia/part-contract/commands`，运行时客户端不会加载它。每条命令只写一份 JSON Schema：`Commands[name].input` 既能校验输入，也能交给 `toCatalogSchema` 生成目录。

```ts
import { commandCatalog, commandTool, Commands } from '@migaia/part-contract/commands'

const result = Commands['draft.checkpoint'].input['~standard'].validate(input)
const catalog = commandCatalog() // 目录：每条命令的出口、权限要求与 schema
const tool = commandTool(Commands['draft.save']) // MCP 工具描述，名字是 draft_save
```

主入口的 `commandDescriptors(commandCatalog(), { transport })` 把读命令变成资源描述、把写命令变成效果描述，蓝图可以直接引用 `cmd.<命令名>@1`。

## 版本数据

版本引用是一个字符串（`checkpoint:`、`snapshot:`、`env:`、`release:`、`label:`、`revision:` 六种写法），用 `parseVersionRef` 解析、`formatVersionRef` 还原。版本说明用 `validateVersionNote` 一次返回全部问题，写入前用 `normalizeVersionNote` 去掉标题首尾空白并给标签去重；重复标签不是错误。

## 带位置的引用

`collectDefinitions(blueprints, catalog, { located: true })` 和 `collectStores(blueprints, { located: true })` 返回每个引用所在的蓝图、节点地址与 JSON Pointer，例如 `/facets/events/click/handler`。不传第三个参数时结果与以前一样，是去重后的 id 列表。

## 规则判定函数

`@migaia/part-contract/doctor` 导出规则内部使用的判定函数（`slotAccepts`、`canAddModifier`、`modifierAppliesTo`、`isBindableDerive` 等）和 `DOM_EVENTS`。编辑器用它们只列出合法的选项，结果与规则检查一致。

## Hook、订阅并发与部件状态

节点元数据的 hook 与状态写法由本包定义，宿主与渲染器照此运行：

- `hooks: [{ as, use, args? }]`：节点的 hook 层，按顺序调用；`{ $hook: '<as>', path? }` 读结果（来源分组 `signals`）；订阅键 `hook:<as>.<event>` 订阅 hook 事件；平台效果 `part.hook.call@1 { node?, as, action, args? }` 调用动作。`hookUses`、`hookEventName`/`parseHookEvent` 是读取这些写法的函数。
- 订阅字段 `concurrency`（`parallel`、`queue`、`restart`、`exhaust`）与 `transition`（本节点或祖先上 `react.transition@1` 的名字）。
- 节点字段 `state: { reducer?, initial? }`，描述种类 `reducer`（`defineReducer`）与平台效果 `part.dispatch@1 { node?, type, payload? }`；`PART_STATE_ASSIGN` 是内置的路径赋值 action。
- hook 参数的 schema 写 `format: 'element'`（单个节点，`HOOK_ELEMENT_SCHEMA`）或接受列表（`HOOK_ELEMENTS_SCHEMA`），值是本蓝图的节点地址或 `$document`、`$window`；`format: 'handle'` 的字段收的是句柄名。
- `ReactHook` 列出 14 个内置 `react.*@1` id。生成代码用的计划：`planHookCalls(node, catalog)`（每个 hook 一次调用，`react.*` 项带 React 写法）、`planTransitions(node)`（哪些订阅包进哪个 `startTransition`）、`planPartState(node)`（节点状态生成 `useReducer` 还是 `useState`）。三者对同一输入输出相同。
- `/doctor` 的 hook 与状态规则在 `hook.*`、`subscription.*`、`state.*` 名下，例如 `hook.unknown`、`hook.event-unknown`、`hook.target-node`、`subscription.concurrency-missing`、`subscription.transition-hook`、`state.reducer-unknown`。

## 应用外壳：错误、边界、导航与窗口

本包登记应用外壳的名字、上限与形状，宿主与插件实现它们（`app-shell.ts`，不依赖运行时）：

- 错误：`ErrorOrigin`（`native`、`render`、`boundary`、`effect`、`resource`、`host`）是报告点给出的来源；平台事件 `PART_ERROR_EVENT`（`part:error`）的 `$event` 是 `{ source, address?, error }`，`error` 是 `summarizeError` 给出的摘要（不含 `stack`）；每宿主每秒至多分派 `ERROR_EVENT_RATE`（20）次。
- 边界：节点的 `boundary` 层 `{ fallback?: { fragment, props? }, resetOn? }`；片段展开把回退片段放到保留槽 `BOUNDARY_FALLBACK_SLOT` 下，回退子树里 `$error` 读边界捕获的错误。规则 `boundary.fallback-fragment`、`boundary.prop-reserved`、`boundary.reset-ref`。
- 导航与窗口：`PLATFORM_EFFECT_ARGS` 里 `router.navigate@1` 的参数（`to`/`href`、`mode`、`query`、`hash`、`state`、`target`、`window`）与三个窗口效果的 schema；`serializeWindowFeatures` 生成 `window.open` 的特性字符串。规则 `navigate.window-first`、`navigate.window-queue`、`navigate.href-target`、`navigate.target-mode`、`navigate.reload-args`。
- 引擎：`ROUTER_ENGINE_PLUGIN`（`part:router-engine`）、`BUILTIN_ROUTER_ENGINE`（`part`）。
- 属性 schema 注解 `PROP_REFS_KEYWORD`（`x-part-refs: true`）：标在属性或字段上，渲染器原样传递其中的值引用、不求值，由部件自己的运行时在自己的作用域里求值（例如路由出口在导航时按目标位置求 `loader.params`）。`propRefsPlan(schema)` 把 schema 编译成标注位置的计划（按 schema 对象缓存），`propRefsChild(plan, field)` 取字段的子计划。
- 编辑层 `NodeLayer` 含 `boundary`，编辑器为它生成一张表单。

## 切片更新与步骤调度

`state.patch@1` 的操作形状、步骤 `schedule` 的写法与 eject 计划都在契约里，宿主与编辑器共用：

- 常量：`PlatformEffect.statePatch`、`PatchOp`（五种操作）、`PatchFailureReason`（`STATE_PATCH_INVALID` 的 `detail.reason`）、`ScheduleMode`、`TaskPriority`、`STORE_ACTION_EFFECT_PREFIX` 与 `storeActionEffectId(namespace, action)`（外部 store 动作的效果 id `store.<命名空间>.<动作名>@1`）、保留参数名 `PATCH_PREVIOUS_ARG`。
- 链步骤类型 `IChainStep` 与订阅 `IEventSubscription` 有可选字段 `schedule`；`resolveStepSchedule` 给宿主要等待的时机（`sync` 与不写都是 `undefined`），`normalizeSchedule` 把编辑器拆开的部分写回作者形式。
- 规则：`state.patch-op-shape`（操作字段与种类不符）、`state.patch-namespace`（一个补丁跨两个命名空间）、`state.patch-update-sync`（`update` 引用异步推导）、`state.patch-index-after-structural`（数组插入、删除或移动过元素后再按下标定位）、`state.store-action-unknown`（`store.` 开头的处理器在目录里没有）、`schedule.literal`、`schedule.options`、`schedule.sync-effect`。已有规则 `state.source-write`、`hook.state-write`、`subscription.transition-context-write` 同样检查补丁的字面量路径；`navigate.window-first`、`navigate.window-queue` 把推迟执行的 `schedule` 与 `debounce@1`、`concurrency: 'queue'` 同样对待。
- eject 计划：`planStepSchedule(schedule)` 返回放在步骤前的等待语句（`task` 把步骤体放进 `scheduler.postTask` 的回调）和用到的原生 API（`requires`），同一输入得到同一文本；`planScheduleFallback(requires)` 为 Safari 缺少的 `scheduler.postTask`、`scheduler.yield`、`requestIdleCallback` 生成一个本地退回模块（`schedule-fallback.ts`），只在全局缺失时安装（`MessageChannel` 与 `setTimeout(0)`），不需要时返回 `undefined`。

## 错误码

source 为 `part.contract`：`BLUEPRINT_INVALID`、`ADDRESS_INVALID`、`ADDRESS_DUPLICATE`、`DESCRIPTOR_INVALID`、`SCHEMA_NOT_SERIALIZABLE`、`SCHEMA_TRANSFORMS`、`ARGS_INVALID`、`RULE_FAILED`、`FRAGMENT_CYCLE`、`FRAGMENT_TOO_DEEP`、`FRAGMENT_TOO_LARGE`、`PATCH_OP_UNSUPPORTED`、`SNAPSHOT_INVALID`。

## 构建与验证

```bash
pnpm --filter @migaia/part-contract run fmt
pnpm --filter @migaia/part-contract run lint
pnpm --filter @migaia/part-contract run typecheck
pnpm --filter @migaia/part-contract run test
```


## 国际化（`$t` 与消息检查）

在蓝图与片段节点属性中使用 `{ $t: 'ns:key', args: { ... } }` 引用消息目录；通过 `parseMessage` 校验单条消息语法，通过 `checkMessages` 校验多语言目录一致性，通过 `descriptorText(descriptor, field, translate)` 读取部件元数据的本地化文字。
