# `@migaia/part-plugin-studio` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。编辑器的界面是 React 部件，需要 `@migaia/part-plugin-dom` 与 `@migaia/part-plugin-react`；同步用到 `@migaia/rpc-host` 与 `@migaia/rpc-plugin-browser`。

## 按场景查找

| 你遇到的问题 | 写法 | 看这一节 |
|---|---|---|
| 开发时能在页面上改蓝图，生产包里没有编辑器 | `defineProject({ dev })`、`project.plugin({}, { dev })` | [安装为开发成员](#安装为开发成员) |
| 换快捷键、默认打开侧栏 | `shortcut`、`open` | [选项](#选项) |
| 选中页面上的某个部件 | Alt 点击 | [选择与侧栏](#选择与侧栏) |
| 改错了想撤回 | 撤销、重做 | [编辑、撤销与问题](#编辑撤销与问题) |
| 看当前页面的蓝图原文 | JSON5 视图 | [JSON5 元数据视图](#json5-元数据视图) |
| 把改动交给评审 | 存为草稿 | [草稿](#草稿) |
| 往侧栏加一个主题 token 面板 | `studio.registerPanel` | [加自己的面板](#加自己的面板) |
| 编辑器里的改动实时出现在画布 | `sync.editorOrigins`、`StudioCanvasClient` | [与编辑器同步（画布）](#与编辑器同步画布) |
| 自己写一个属性面板 | `@migaia/part-plugin-studio/form` | [`/form` 子入口](#form-子入口) |

## 安装为开发成员

项目定义的 `dev` 列出只在开发和演示环境安装的插件：

```ts
export default defineProject({
  name: 'site',
  plugins: [routerPlugin(), sitePlugin],
  dev: [studioPlugin()],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

- 客户端入口用 `project.plugin({}, { dev: true })` 时，`dev` 成员装在 `plugins` 之后；`project.plugin()` 不装它们。常见写法是把开关交给打包器的开发标志，例如 `project.plugin({}, { dev: process.env.NODE_ENV !== 'production' })`。
- `partom doctor` 与 `partom preview` 总是装上开发成员；`partom build`、`partom manifest` 只有带 `--dev` 时才装，所以演示站用 `--dev` 构建，生产发布不带。
- 依赖编辑器 Feature 的插件（例如往侧栏加面板的插件）也放在 `dev` 里，否则生产环境里它找不到编辑器。

编辑器在插件的就绪阶段装入 `studio` 蓝图，并在 `document.body` 末尾挂上侧栏，`await host.ready()` 会等它完成。

## 选项

| 选项 | 默认值 | 作用 |
|---|---|---|
| `catalog` | `null` | 目录服务 `{ service, project, token? }`；`token` 是返回令牌的函数。为 `null` 时不保存草稿 |
| `shortcut` | `'Alt+Shift+E'` | 显示或隐藏侧栏的快捷键 |
| `open` | `false` | 启动时就打开侧栏 |
| `sync` | `{ editorOrigins: [] }` | 画布同步：`editorOrigins`、`target`、`mountRoot`、`modules`，见[与编辑器同步（画布）](#与编辑器同步画布) |

选项可以写在宿主级 `config: { studio: {...} }`、工厂参数 `studioPlugin({...})` 或项目参数 `project.plugin({ studio: {...} }, { dev: true })`，后者覆盖前者。令牌用函数给出，便于从登录状态读取，不把令牌写进配置。

## 选择与侧栏

- 按住 Alt 点击页面上带部件地址的元素，就选中这个节点；它所在的蓝图成为编辑目标，页面上画出它的轮廓，窗口滚动或尺寸变化时轮廓跟着移动。
- 还没有选中任何节点时，编辑目标是除 `studio` 以外第一个装入的蓝图。
- 侧栏有五个内置标签：节点树（Tree）、属性（Props）、问题（Issues）、目录（Catalog）、元数据（Metadata），后面跟着其他插件登记的面板。
- 目录标签按定义种类列出当前目录内容；设置了诊断上下文（远端插件装入版本后会设置）时，同时显示当前版本。

## 编辑、撤销与问题

属性标签的表单由选中部件的描述生成：`editor` 提示里的 `order` 决定字段顺序、`variants` 变成下拉框，再按 props 的 JSON Schema（枚举是下拉框，数字、布尔、对象、数组各有控件），最后补上节点已有但描述里没有的属性。事件一栏列出部件声明的事件和常用 DOM 事件。

每次修改都是一组 JSON Patch，交给宿主的 `blueprint.patch`，宿主只重算受影响的地址，页面立刻更新。规则报 error 的修改不生效，页面保持原样，问题出现在问题标签里（`STUDIO_PATCH_REJECTED`，不经 `onError`）。工具栏的撤销、重做按钮在已接受的修改之间来回。

## JSON5 元数据视图

元数据标签以 JSON5 显示当前目标蓝图：键不带引号、语法高亮、部件节点旁的注释写出部件标题（例如 `// Button`），事件处理器旁写出 effect 的来源。这个视图只用来查看，不能直接编辑。

同样的打印函数也导出了，可以用在你自己的界面里：

```ts
import { printJson5, printJson5Tokens } from '@migaia/part-plugin-studio'

const text = printJson5(host.blueprint.document('site'), {
  title: (tag) => host.catalog.get(tag)?.descriptor.title
})
const tokens = printJson5Tokens(document) // [{ kind: 'key' | 'string' | … | 'comment', text, address? }]
```

`printJson5Tokens` 返回带种类的片段，节点的第一个片段带 `address`，方便做高亮和点击定位。

## 草稿

侧栏的 “Save draft” 把各蓝图还没保存的修改作为一个变更集提交：

- 请求是 `POST <service>/p/<project>/drafts/changesets`，每份蓝图一项，内容是累积的 JSON Patch；`token()` 返回值存在时带 `authorization: Bearer <令牌>`。
- 成功后清空未保存列表，结果按蓝图列出状态；之后可以在目录服务里评审，或用 `partom pull` 合并进工作区。
- 失败时显示 `STUDIO_DRAFT_FAILED`，修改保留，可以再试。
- 没有配置 `catalog` 时保存什么也不做。

## 加自己的面板

面板就是一份蓝图，显示在侧栏的一个标签下。插件依赖编辑器的 Feature `studio`，在 `onInstall` 里用宿主签发的凭证登记，代结束时撤销：

```tsx
import { definePart, definePartPluginFactory, type IGenerationSignal, type IPluginOwner } from '@migaia/part-host'
import { bindReactComponent } from '@migaia/part-plugin-react'
import { studioPlugin, type IStudioPanelRegistration } from '@migaia/part-plugin-studio'
import { defineFeature } from '@migaia/plugin-host/features'

const tokensPanel = definePart({ id: 'tokens-panel@1', title: 'Tokens panel' })

/** 用这一代插件的凭证登记面板，插件释放时撤销。 */
function registerTokens(
  features: Readonly<Record<string, unknown>>,
  signal: IGenerationSignal,
  owner: IPluginOwner
): void {
  const studio = features.studio as { registerPanel(registration: IStudioPanelRegistration): () => void }
  const revoke = studio.registerPanel({ owner, id: 'tokens', title: 'Tokens', blueprint: 'tokens-panel' })
  signal.addEventListener('abort', revoke, { once: true })
}

export const tokensPlugin = definePartPluginFactory<'tokens', Record<string, never>>({
  name: 'tokens',
  defaults: {},
  setup: () => ({
    parts: [tokensPanel],
    implementations: [bindReactComponent(tokensPanel, TokensEditor)],
    features: {
      studio: defineFeature((_core, deps: { readonly studio: unknown }) => deps.studio as object, {
        studio: studioPlugin.getFeature('studio')
      } as never)
    },
    onInstall: registerTokens
  })
})
```

- `blueprint` 是面板蓝图的 id，这份蓝图要已经装入（随远端快照，或由 `host.blueprint.load` 装入）。
- 同一个插件的新一代再登记同一个 id 时顶替旧的；别的插件登记同一个 id 时抛 `STUDIO_PANEL_DUPLICATE`。`owner` 必须是宿主在 `onInstall` 交给插件的凭证，手写的 `{ name }` 会被拒绝（part-host 的 `OWNER_INVALID`）。
- 插件被 `configure` 替换后面板仍在；插件被卸载时面板随之消失。

Feature `studio` 还提供 `select(address)`（选中一个节点）、`open(open?)`（打开或关闭侧栏）和 `controller()`（编辑器的控制器：`snapshot()`、`subscribe()`、`patch()`、`undo()`、`redo()`、`saveDraft()`、`target()` 等）。

## 站内编辑器界面（蓝图与片段）

站内编辑器的界面是蓝图 `studio`：右侧 `sidebar-*`、工具栏按钮、`tabs-*` 标签页与保存结果，全部是 `@migaia/part-plugin-shadcn` 的部件，加上本包的七个片段与原语 `studio-panel-outlet@1`。因此同一宿主要装 `shadcnPlugin()`；没有装时侧栏不显示（报告一次），画布同步照常工作。

- 片段：`studio-layer-fields@1`（参数 `blueprint`、`group`、`layer` 或 `section`）、`studio-behavior-info@1`、`studio-node-inspector@1`、`studio-node-tree@1`、`studio-issue-list@1`、`studio-catalog-overview@1`、`studio-json5-view@1`。片段只是数据，可在线复制后拆开改。
- 数据来自只读一类数据的资源（`STUDIO_RESOURCE`），动作是单一职责的效果（`STUDIO_EFFECT`）：字段改值经 `studio.field-ops@1` 再 `then` 到 `studio.draft-edit@1`；规则问题按路径显示在对应字段旁（`data-studio-issue`）。
- 状态在命名空间 `studio`：`studio.site`（`open`、`tab`、`blueprint`、`saveResults`、`panels`）、`studio.draft.<蓝图>`、`studio.assetPick`；撤销、重做按钮绑定派生 `studio.current.history@1`。
- 事件源 `studio:shortcut`（快捷键）与 `studio:page-select`（Alt 点击选中）。

## 与编辑器同步（画布）

站点页（或 `partom preview --editor` 生成的画布页）装 `studioPlugin` 时配置 `sync`，就成为编辑器的画布，只经 rpc 服务 `part.studio` 通信：

```ts
studioPlugin({
  sync: {
    editorOrigins: ['https://editor.example.com'], // 允许连接的编辑器来源；空表示不同步
    target: 'auto', // 有父窗口用父窗口，否则用 opener
    mountRoot: 'app', // `load` 挂载用的元素 id
    modules: (host, modules, definitions, remove) =>
      loadRemoteModuleBytes(host, modules, { shared, data: definitions, remove })
  }
})
```

- 每个来源一个只监听的 rpc 宿主；只处理来源窗口是目标窗口、`event.origin` 等于该来源的消息，回复只发往该来源，从不用 `'*'`。不读 `location.ancestorOrigins` 与 `document.referrer`。
- 画布提供 14 个方法（`STUDIO_SERVICE`）：`hello`、`blueprints`、`document`、`load`、`unload`、`patch`、`select`、`modules`、`dropTargets`、`hit`、`endDrag`、`tryResource`、`highlight`、`trace`。`load`、`unload`、`patch`、`select`、`modules` 按到达顺序串行执行；`hit` 合并到下一个动画帧，同一帧里较早的请求以 `superseded` 结束。
- `blueprints()` 与 `hit` 结果里的 `version` 是画布端修订号：每次 `load`、`patch`、`unload` 加一，用来判断拖动结果是否过期（`stale`）。
- 令牌从不进入画布：模块字节由编辑器侧取回，以字节推入，画布用注入的装入函数校验后装入。

编辑器侧用 `/client` 的 `StudioCanvasClient`：

```ts
import { StudioCanvasClient } from '@migaia/part-plugin-studio/client'
import { DraftDocument } from '@migaia/part-plugin-studio/edit'

const client = new StudioCanvasClient({ url: 'https://preview.example.com/', onIssues: show })
await client.attach(iframe) // 画布必须与编辑器不同来源，否则 STUDIO_CANVAS_NOT_ISOLATED
const draft = new DraftDocument(document, base)
client.track(draft, { mount: true }) // 编辑本地生效，异步推给画布；重载后整份重放
draft.edit(ops)
```

客户端按“代”工作：`attach`、`open`、画布重载与 `close` 都结束当前一代，未完成的调用以 `STUDIO_CANVAS_CLOSED` 结束（原因在 `cause`）。`attach` 后第一个 iframe `load` 事件只触发一次 `hello` 探测，之后的 `load` 认定画布重载：换新 rpc 宿主、重放最近一次 `modules`，再整份推送每个跟踪的草稿。`modules` 进行中到达的 `load` 只保留最新一份，模块成功后再发、失败则以同一个错误拒绝。`rewrite` 选项在每次发送前现场改写文档或补丁，结果不保存；改写结果带 `expiresAt` 时，在最早到期前 15 分钟整份重推。

## 编辑器插件 `studioEditorPlugin`

编辑器页（如 workbench）装 `studioEditorPlugin({ sessions: { main: {} }, commands })`，`commands` 是命令物料 `part.commands` 的 Feature 引用。它只经元数据对外：

- 部件：`studio-canvas-frame@1`（props `session`、`url`，画布 iframe 带 `data-studio-canvas`）、`studio-drop-line@1`（props `active`、`line`、`legal`，绑定 `$state: 'studio.drag.*'`）。
- 状态命名空间 `studio`：`studio.draft.<蓝图>`（`dirty`、`canUndo`、`canRedo`、`selection`、`removed`）、`studio.draftVersion`（项目级服务端草稿版本）、`studio.drag`、`studio.canvas.<会话>`。
- 效果：`studio.draft-open@1`、`studio.draft-edit@1`（`ops` 或 `insert`、`move`、`copy`、`delete`、`wrap`、`wrapRoot`，结果 `{ address? }`）、`studio.draft-undo@1`、`studio.draft-redo@1`、`studio.draft-select@1`、`studio.draft-remove@1`、`studio.draft-unremove@1`、`studio.draft-close@1`、`studio.draft-save@1`、`studio.draft-checkpoint@1`、`studio.draft-resolve@1`、`studio.draft-restore@1`、`studio.draft-pin@1`、`studio.canvas-open@1`、`studio.canvas-close@1`、`studio.canvas-highlight@1`、`studio.canvas-trace@1`、`studio.canvas-try-resource@1`、`studio.canvas-modules@1`、`studio.drop-check@1`、`studio.material-node@1`、`studio.field-ops@1`。
- 拖放：调色板在 `dataTransfer` 上写 `MATERIAL_MIME`（`{ material, revision?, asset? }`），事件源 `studio:drag-start`、`studio:drag-over`、`studio:drop`、`studio:drag-cancel` 发出拖放事件；放置流程是 `studio:drop` 上的订阅链，默认链为常量 `STUDIO_DROP_SUBSCRIPTION`。
- 有未保存操作的草稿经 `host.forms.track` 登记到离开守卫。

## 结构操作（`/edit`）

`insertOps`、`moveOps`、`copyOps`、`deleteOps`、`wrapOps`（单个节点或相邻兄弟包成片段）、`wrapRootOps`（布局成为新根）与 `materialNode` 都是纯函数，输入蓝图与地址，输出 JSON Patch，不改输入。地址不存在抛 `STUDIO_ADDRESS_UNKNOWN`，结构不合法抛 `STUDIO_STRUCTURE_INVALID`（`reason` 为 `StudioStructureReason`）。`DraftDocument` 是一个蓝图的本地草稿：本地优先的编辑、撤销、重做、`artifact()`、`removal()` 与 `markSaved(base, version)`。

## `/form` 子入口

`layerForm(layer, entry, context)` 为十一个节点层（`props`、`attrs`、`aria`、`data`、`style`、`slots`、`events`、`motion`、`template`、`hooks`、`boundary`，层名取自 part-contract 的 `NodeLayer`）以及节点分组 `node`（`when`、`form`、`state`）和蓝图分组 `blueprint`（`title`）生成字段；`fieldOps`/`fieldEdit` 把一次改值（或引用种类切换、列表追加与删除）换算成 JSON Patch，语法不合格的键与 JSON 不产生补丁并返回提示。`LinkageOptions` 只列合法选项，合法性一律由 part-contract 导出的规则判定函数回答。`StudioHook` 是自动化钩子的属性名（`data-studio-layer`、`data-studio-field` 等）。

## Hook、部件状态与 transition 字段

- `hooks` 层把节点的 hook 列成一个可追加、删除、上下移动的列表：每项是名字 `as`（即时检查命名与重名）、按类型分组的 hook 选择（含内置 `react.*@1`）和由 hook 参数 schema 生成的参数表单；`format: 'element'` 的参数从本蓝图的节点地址里选。`$hook` 候选按作用域列出：本节点在前、祖先在后，同名就近；`hooks` 项的参数只能读排在它前面的项。
- 节点分组 `state` 编辑节点的部件状态：`reducer` 只列目录里的 `defineReducer`，`initial` 是 JSON 值；只读字段 `eject` 显示这份状态生成 React 代码时用 `useReducer` 还是 `useState`（part-contract 的 `planPartState`）。
- 订阅分组的 `transition` 只列本节点与祖先上 `react.transition@1` 的名字；清空即移除。
- 画布的 `trace` 应答带两份运行时值：`partState` 是该实例的部件状态快照（经宿主当前的部件状态后端读取），`hookState` 是节点上每个 `react.state@1` 的当前值（按 hook 名）。hook 状态只在运行时存在，不写进文档，也不随草稿保存。

## 错误边界层与导航表单

- `boundary` 层编辑节点的错误边界：`fallback/fragment` 从目录里的片段中选；`fallback/props` 是该片段参数 schema 生成的表单（不含保留名 `error`、`boundary`）；`resetOn` 是值引用列表，任一值变化时边界自动重置。写回的元数据通过契约的形状检查与片段展开检查。
- 订阅的 `catch` 是一个可追加、删除、上下移动的步骤列表；只写了一步的 `catch` 在原位编辑，追加第二步时改写成列表。
- 导航、窗口、`part.boundary.reset@1` 与 `router.submit@1` 的参数表单由契约的平台效果 schema 生成。`router.navigate@1` 的 `window` 特性分组只在 `target` 设为 `_self` 以外的值（或已写了 `window`）时显示。
- 打开画布窗口要在点击里同步进行：调用方先用 `part.window.open@1` 打开窗口，再把句柄交给 `studio.canvas-open@1 { session, url, window }`；`StudioCanvasClient.attachWindow(window)` 接上已打开的窗口，本包源码不再调用 `window.open`。

## 状态补丁与步骤调度表单

- **补丁操作列表：** 处理器为 `state.patch@1` 的步骤，参数表单是有序的 `ops` 列表，可以增加（新项是空的 `set`）、删除、拖动排序。每项先选操作种类与路径，再只显示该种类的字段：`set` 有目标（`match`、`index`、`at`）、`value` 与 `update`（推导 id 与参数）；`merge` 有目标与对象值；`remove` 只有目标；`insert` 有值和位置（`before`、`after`、`index`）；`move` 有 `from` 与 `to`。路径所在命名空间的 store 有 schema 时，`match.key` 从数组元素的字段里选。
- **`schedule` 字段：** 处理器、每个 `then` 步骤和每个 `catch` 步骤都有 `schedule`：先选模式，选 `task` 时再显示 `priority` 与 `delay`，选 `idle` 时显示 `timeout`。写回的是作者形式：没有选项时只写模式字符串，选 `sync` 时删掉该字段。
- **`catch` 步骤的条件：** `catch` 步骤与链里的步骤一样有 `when` 条件字段，条件里可以读 `$error`。

## 错误码

`STUDIO_PATCH_REJECTED`、`STUDIO_DRAFT_FAILED`、`STUDIO_PANEL_DUPLICATE`，以及 `STUDIO_ADDRESS_UNKNOWN`、`STUDIO_STRUCTURE_INVALID`、`STUDIO_CANVAS_NOT_ISOLATED`、`STUDIO_CANVAS_CLOSED`、`STUDIO_MODULES_FAILED`、`STUDIO_MODULES_UNSUPPORTED`、`STUDIO_REQUEST_INVALID`、`STUDIO_RESOURCE_TRIAL_FAILED`、`STUDIO_MATERIAL_UNKNOWN`。完整说明见仓库的错误码登记表。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式），JSON5 打印另有一个 Node 测试。

```bash
pnpm --filter @migaia/part-plugin-studio run fmt
pnpm --filter @migaia/part-plugin-studio run lint
pnpm --filter @migaia/part-plugin-studio run typecheck
pnpm --filter @migaia/part-plugin-studio run test
```


## 在属性面板绑定消息（`$t`）

在属性绑定选择器中切换到 `message` 种类，按命名空间选择消息键并预览当前语言译文。
