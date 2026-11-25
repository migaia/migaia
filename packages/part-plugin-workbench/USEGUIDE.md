# part-plugin-workbench 使用指南

## 会话结局

传输遇到会话问题时，由事件源 `wb.session@1` 发出事件，蓝图订阅后用元数据处理。一个节点的一个事件名只能有一个订阅，所以每种结局放在一个节点上：

```json
{ "events": { "wb:session": { "handler": "part.set-state@1", "options": { "outcome": "ended" }, "args": { "path": "wb.session.ended", "value": true } } } }
```

- `ended`：5174 的转发前缀返回无体 404，或 `SCOPE_NOT_FOUND` 之后 `{api}/session` 显示项目已被替换。`wbf-session-ended@1` 的对话框读 `wb.session.ended` 打开，页面不重载。
- `login-required`：设了 `loginRoute`、页面还没有得到过成功回答时的 `AUTH_REQUIRED`，详情 `{ outcome, to }`。
- `reauth-required`：页面已打开后的 `AUTH_REQUIRED`。

每种结局之外，这次调用照常以带码错误拒绝。

## 进入页面与提交按钮

页面进入时要做的事用节点 hook `wb.enter@1` 表达：

```json
{ "hooks": [{ "as": "enter", "use": "wb.enter@1" }], "facets": { "events": { "hook:enter.enter": { "handler": "part.read@1", "args": { "resource": "cmd.blueprint.get@1" } } } } }
```

它在节点挂载后的 effect 里发一次 `enter`（详情 `{ entered: true }`）；开发态的 StrictMode 会按 React 语义发两次，依赖“只发一次”的订阅写 `concurrency: 'exhaust'` 或在链里判断。片段里的提交按钮订阅都写 `concurrency: 'exhaust'`，并把按钮的 `disabled` 绑到 `{ "$derive": "part.subscription.pending@1" }`，运行中的重复点击直接丢弃；下拉选择等值变化用 `queue`，按顺序逐个运行。

## 在新窗口打开编辑器

页面管理与画布都在新窗口打开，链写成三步，第一步在点击里同步打开空白窗口，之后再把异步取得的地址设进同一个窗口（以前的 `wb.tab-open@1`、`wb.tab-navigate@1`、`wb.tab-close@1` 已删除）：

```json
{ "concurrency": "exhaust",
  "handler": "part.window.open@1", "args": { "target": "_blank", "window": { "noopener": true } },
  "then": [
    { "handler": "cmd.editor.launch@1", "args": { "project": { "$route": "params.project" } } },
    { "handler": "part.window.navigate@1", "args": { "window": { "$origin": "window" }, "href": { "$previous": "url" } } }
  ],
  "catch": [
    { "when": { "$origin": "window" }, "handler": "part.window.close@1", "args": { "window": { "$origin": "window" } } },
    { "handler": "toast.show@1", "args": { "type": "error", "title": { "$error": "message" } } }
  ] }
```

`catch` 是两步的列表：先关掉已打开的空白窗口（弹窗被拦截时没有窗口，`when` 跳过），再显示一条错误提示；失败也记入 `page.run.launch`。画布按钮先 `part.window.open@1`（命名目标 `studio-canvas-<会话>`，不切断 `opener`），再把句柄交给 `studio.canvas-open@1`。本包源码不调用 `window.open`（lint 规则禁止）。

## 命令错误

| 码 | 什么时候 | 原始错误 |
|---|---|---|
| `WORKBENCH_COMMAND_REJECTED` | 目录服务返回带码拒绝 | `cause` 上有服务端的 `source`、`code`、`message`、`path`、`issues` |
| `WORKBENCH_COMMAND_FAILED` | 网络失败、非 JSON、无错误体的 5xx 或 404 | `cause` 是原始错误 |
| `WORKBENCH_COMMAND_ABORTED` | 调用方取消 | 原生 `AbortError`，`cause` 是中止原因 |
| `WORKBENCH_COMMAND_TIMEOUT` | 超过截止时间 | 原生 `TimeoutError` |

结果未知时传输不会自己重发；用户再次操作是新的分派、新的幂等键。

## 素材地址

`AssetUrlRewrite` 交给 `studioEditorPlugin` 的画布会话作 `rewrite`：它收集文档或补丁里的素材哈希，向 `POST {api}/asset-urls` 要一次签名地址再改写引用，并返回最早到期时刻，供会话在到期前重放。


## 配置界面语言

工作台本身不固定语言；宿主应用只需在自己的插件中通过 `defineLocales({ default: 'zh-CN', supported: ['zh-CN', 'en'], persist: 'local' })` 配置语言，即可让全部 `wbf-*` 片段与错误提示按当前语言显示。
