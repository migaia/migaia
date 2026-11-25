# @migaia/part-contract

part 平台的数据与校验契约：蓝图格式、part 地址、描述符、行为配置组、Standard Schema 接入和规则引擎。它不依赖 DOM、Node、Bun 或 React，编辑器、服务端、CLI 和宿主运行同一套规则。

## 从这里开始

```ts
import { createRuleEngine, parseBlueprint } from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

const engine = createRuleEngine({ rules: builtinRules, catalog })
const issues = engine.run('authored', parseBlueprint(input))
```

`catalog` 是一个只读视图：`get(id)` 返回描述符，`majors(name)` 返回某个名称可用的主版本，`writesFor(tag)` 返回增强器声明会写入的字段。

## 地址

- 节点有 `id` 时地址段就是 `id`，否则是 tag 名（去掉 `@主版本`，文法外的字符换成 `-`）。
- 同级多个同名节点加序号：`orders/button#0`、`orders/button#1`。
- slot 里的节点在中间加 `slot.<名称>` 段：`orders/filter/slot.empty/text`。
- 模板行实例在静态地址后加行键：`orders/rows/status@item:123`。模板宿主用 `template: { itemKey, items, node }` 声明重复的子树，`rows` 是 `{ $state }` 绑定或字面量数组，`node` 内的 `{ $item: '字段' }` 读取当前行。

## 规则

`/doctor` 导出 37 条内置规则，分为 html、aria、slot、catalog、style、event、flow、behavior、layout、resource、field、security 十二组。规则只有 `authored`（原始蓝图）和 `resolved`（增强后）两个阶段；渲染后的检查由 `partom doctor --rendered` 完成。`authored` 阶段会把增强器 `writes` 声明的字段视为会被补上。

规则抛错时不会中断其他规则，而是产生一条 `RULE_FAILED` 问题，原错误在问题的 `cause` 上。

## Hook 与部件状态

节点元数据的 hook 与状态写法由本包定义，宿主与渲染器照此运行：

- `hooks: [{ as, use, args? }]`：节点的 hook 层，按顺序调用；`{ $hook: '<as>', path? }` 读结果（来源分组 `signals`）；订阅键 `hook:<as>.<event>` 订阅 hook 事件；平台效果 `part.hook.call@1 { node?, as, action, args? }` 调用动作。`hookUses`、`hookEventName`/`parseHookEvent` 是读取这些写法的函数。
- 订阅字段 `concurrency`（`parallel`、`queue`、`restart`、`exhaust`）与 `transition`（本节点或祖先上 `react.transition@1` 的名字）。
- 节点字段 `state: { reducer?, initial? }`，描述种类 `reducer`（`defineReducer`）与平台效果 `part.dispatch@1 { node?, type, payload? }`；`PART_STATE_ASSIGN` 是内置的路径赋值 action。
- hook 参数的 schema 写 `format: 'element'`（单个节点，`HOOK_ELEMENT_SCHEMA`）或接受列表（`HOOK_ELEMENTS_SCHEMA`），值是本蓝图的节点地址或 `$document`、`$window`；`format: 'handle'` 的字段收的是句柄名。
- `ReactHook` 列出 14 个内置 `react.*@1` id。生成代码用的计划：`planHookCalls(node, catalog)`（每个 hook 一次调用，`react.*` 项带 React 写法）、`planTransitions(node)`（哪些订阅包进哪个 `startTransition`）、`planPartState(node)`（节点状态生成 `useReducer` 还是 `useState`）。三者对同一输入输出相同。
- `/doctor` 的 hook 与状态规则在 `hook.*`、`subscription.*`、`state.*` 名下，例如 `hook.unknown`、`hook.event-unknown`、`hook.target-node`、`subscription.concurrency-missing`、`subscription.transition-hook`、`state.reducer-unknown`。

## 参数 schema

`toCatalogSchema` 接受任何 Standard Schema v1 校验库（zod、valibot、arktype），读取它的 JSON Schema 写入目录。`assertNoTransform` 拒绝会转换值的 schema，因为远端传来的参数必须原样通过校验。

## 编辑提示、命令与版本数据

- 编辑提示：描述的 `editor` 只接受十三个有类型的键，`materialCategoryOf` 给出物料大类。
- 命令：子入口 `@migaia/part-contract/commands` 提供全部命令的输入输出 schema、目录与 MCP 工具映射。
- 版本数据：`parseVersionRef`、`validateVersionNote`、`normalizeVersionNote`。
- 带位置的引用：`collectDefinitions` / `collectStores` 的 `{ located: true }` 模式。
- 规则判定函数：`@migaia/part-contract/doctor` 的 `slotAccepts`、`canAddModifier` 等。

详见 [使用手册](./USEGUIDE.md)。

## 应用外壳

错误来源与 `part:error`、节点 `boundary` 层、导航参数与窗口效果 schema、路由引擎插件名，以及让渲染器不求值值引用的属性 schema 注解 `x-part-refs`。见 [使用手册](./USEGUIDE.md#应用外壳错误边界导航与窗口)。

## 切片更新与步骤调度

`state.patch@1` 的操作形状（`PatchOp`、`PatchFailureReason`）、步骤的 `schedule`（`ScheduleMode`、`TaskPriority`、`resolveStepSchedule`）、外部 store 动作的效果 id（`storeActionEffectId`）、八条规则与 eject 计划 `planStepSchedule`、`planScheduleFallback`。详见 [使用手册](./USEGUIDE.md#切片更新与步骤调度)。

## 错误码（source `part.contract`）

`BLUEPRINT_INVALID`、`ADDRESS_INVALID`、`ADDRESS_DUPLICATE`、`DESCRIPTOR_INVALID`、`SCHEMA_NOT_SERIALIZABLE`、`SCHEMA_TRANSFORMS`、`ARGS_INVALID`、`RULE_FAILED`、`FRAGMENT_CYCLE`、`FRAGMENT_TOO_DEEP`、`FRAGMENT_TOO_LARGE`、`PATCH_OP_UNSUPPORTED`、`SNAPSHOT_INVALID`。


## 国际化契约（i18n）

- 值引用新增 `$t`（`{ $t: '<命名空间>:<键>', args? }`），归类为 `context` 来源；`valueRefKey`、`collectArgRefs` 与平台引用表（种类 `message`）均支持。
- 消息解析与检查：`parseMessage`（线性扫描字符串插值、`$plural` 与 `$select`）、`checkMessages`（检查缺键、多余键、参数不一致、语法与错误映射目标）以及内置 doctor 规则 `message.unknown`。
- 部件元数据本地化：`MESSAGE_META_KEY`（`meta['part.i18n']`）与 `descriptorText(descriptor, field, translate?)`。
- 错误原因链摘要：`summarizeCauses(error)`（至多 `ERROR_CHAIN_LIMIT = 8` 条）；平台效果 `PlatformEffect.localeSet`（`part.locale.set@1`）与平台推导 `PlatformDerive.i18nError`（`part.i18n.error@1`）。
