# @migaia/part-plugin-workbench

编辑器（5174）与工作坊（5176）共用的界面插件。界面全部是 part 元数据：两个领域部件、组合片段、单步效果，以及唯一的命令传输。应用只装配插件、写蓝图，不写界面代码。

## 安装

```ts
import { workbenchCommands, workbenchPlugin } from '@migaia/part-plugin-workbench'

// 项目成员：layoutsPlugin()、routerPlugin()、shadcnPlugin()、workbenchPlugin()、workbenchCommands……
```

- `workbenchPlugin({ api, deadlines, loginRoute })`：`api` 是应用自己的同源转发前缀（默认 `/api`），不是同源路径时安装失败；`loginRoute` 只在 5176 设。
- `workbenchCommands`：命令表生成的资源与效果，读命令是资源 `cmd.<命令名>@1`，写命令是效果 `cmd.<命令名>@1`，全部经 Feature `workbench.transport` 发出。它的 `commands` Feature 就是 studio 的 `part.commands`。

## 提供的内容

- 部件：`wb-shell@1`（编辑器外壳布局，右栏可收起）、`wb-dependency-graph@1`（物料依赖图，`graph` 直接绑定 `cmd.material.graph@1`，点节点发 `select`）。
- 片段：`wbf-editor-bar@1`、`wbf-session-ended@1`、`wbf-note-form@1`、`wbf-context-display@1` 等，片段由 shadcn、studio、router 的部件组合，可以在编辑器里复制后拆开。
- 状态：内存命名空间 `wb`（`wb.session.*`、`wb.modules.*`），按用户持久化的命名空间 `wbPrefs`（`wbPrefs.lastTenant`）。
- 事件源 `wb.session@1`，事件名 `wb:session`，用订阅的 `options.outcome` 选择结局：`ended`、`login-required`、`reauth-required`。
- 节点 hook `wb.enter@1`（类型 `lifecycle`）：节点挂载后发出一次 `enter` 事件，蓝图写 `hooks: [{ as: 'enter', use: 'wb.enter@1' }]` 并订阅 `hook:enter.enter`。提交类按钮与片段的订阅带 `concurrency: 'exhaust'`，按钮的 `disabled` 绑定 `part.subscription.pending@1`，运行中的重复点击被丢弃。
- 新窗口（页面管理、画布）经平台效果 `part.window.open@1` → `cmd.editor.launch@1` → `part.window.navigate@1` 打开，见 [使用手册](./USEGUIDE.md#在新窗口打开编辑器)。
- 错误码见 `src/error-code.ts`：`WORKBENCH_COMMAND_FAILED`、`WORKBENCH_COMMAND_REJECTED`、`WORKBENCH_COMMAND_ABORTED`、`WORKBENCH_COMMAND_TIMEOUT`。

浏览器代码不持有任何目录服务凭据：请求只发到同源前缀，凭据是应用服务端签发的 `HttpOnly` Cookie。


## 国际化（`wb` 消息目录）

- `workbenchPlugin` 通过 `defineMessages` 贡献 `wb` 命名空间的 `en`（缺省）与 `zh-CN` 内联目录及宿主级错误映射表（不声明 `locales`，由宿主应用决定界面语言）。
- 全部片段与部件文案通过 `$t`、`useMessage` 与 `meta['part.i18n']` 引用 `wb` 目录；表单失败提示通过 `part.i18n.error@1` 解析（位置相关错误码在调用处通过 `keys` 区分），HTTP 429 `Retry-After` 自动转换为 `messageArgs`。
