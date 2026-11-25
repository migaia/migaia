# @migaia/part-plugin-studio

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

站内编辑器：在正在运行的站点页面上直接改蓝图。按住 Alt 点击页面上的任何部件就选中它，侧栏里有节点树、按部件描述生成的属性表单、问题列表、目录总览和带注释的 JSON5 元数据视图。改动立刻作用于当前页面，可以撤销、重做，也可以存为目录服务的草稿。作为编辑器的画布时，两边只经 rpc 服务 `part.studio` 同步。

编辑器本身也是用部件和一份蓝图（`studio`）搭起来的，所以别的插件可以往侧栏里加自己的面板。

## 从这里开始

站内编辑器只在开发和演示环境使用，所以放在项目定义的 `dev` 里，而不是 `plugins` 里；界面由 `@migaia/part-plugin-shadcn` 的部件组成，宿主里要同时装 `shadcnPlugin()`：

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { studioPlugin } from '@migaia/part-plugin-studio'

export default defineProject({
  name: 'site',
  plugins: [sitePlugin],
  dev: [studioPlugin({ catalog: { service: 'https://catalog.example.com', project: 'site' } })],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

开发入口用 `project.plugin({}, { dev: true })` 装上开发成员；生产入口写 `project.plugin()`，产物里就没有编辑器：

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin({}, { dev: true }), remotePlugin(remoteOptions)]
})
await host.ready() // 也等待编辑器侧栏挂好
host.mount(document.getElementById('app'), 'site')
```

打开页面后按 `Alt+Shift+E` 显示侧栏，按住 Alt 点击部件选中它。

## 它做什么

- **选择：** Alt 点击带部件地址的元素即选中对应节点，它所在的蓝图成为编辑目标，页面上画出轮廓。
- **编辑：** 属性表单由部件描述（props 的 JSON Schema 与 `editor` 提示）生成；每次修改是一组 JSON Patch，宿主只重算受影响的地址。规则报错的修改不会生效，问题显示在问题列表里。
- **Hook 与部件状态：** `hooks` 层列表、节点的 `state`（reducer、`initial` 与只读的 eject 形式）、订阅的 `transition` 都有表单字段；画布追踪应答带部件状态快照与 `react.state@1` 的当前值（只在运行时，不进草稿）。
- **元数据：** JSON5 视图显示当前蓝图，带语法高亮，注释里写出部件的标题和 effect 的来源。它只用来查看。
- **草稿：** “Save draft” 把还没保存的修改作为一个变更集提交给目录服务；失败时修改保留，可以重试。
- **画布同步：** 配置 `sync.editorOrigins` 后，页面成为编辑器的画布，经唯一的 rpc 服务 `part.studio` 提供装入、补丁、模块推入、拖放命中、资源试调、高亮与追踪；只接受白名单来源，令牌不进入画布。
- **`studioEditorPlugin`：** 编辑器侧的草稿、画布会话、拖放与草稿命令，全部经效果、状态 `studio.*`、事件源与两个原语部件对外。
- **`/form` 子入口：** 十一个节点层（含 `hooks` 与错误边界层 `boundary`）与节点、蓝图分组的表单模型、改值到 JSON Patch 的换算与只列合法选项的 `LinkageOptions`，不依赖 React 和 DOM。
- **`/edit` 子入口：** 插入、移动、复制、删除、包成片段、换根的纯结构函数与本地草稿 `DraftDocument`。
- **`/client` 子入口：** 编辑器侧的 `StudioCanvasClient`（隔离检查、代次、截止、模块先于蓝图、草稿推送与重放）。
- **`/protocol` 子入口：** `part.studio` 的方法名、调用路径与请求、结果类型。

## 状态补丁与调度表单

`state.patch@1` 的有序操作列表表单、每个步骤的 `schedule` 字段，以及 `catch` 步骤的 `when` 条件。见 [使用手册](./USEGUIDE.md#状态补丁与步骤调度表单)。

## 错误码（source `part.studio`）

`STUDIO_PATCH_REJECTED`（修改被规则拒绝；问题返回并显示，不经 `onError`）、`STUDIO_DRAFT_FAILED`（保存草稿失败；修改保留）、`STUDIO_PANEL_DUPLICATE`（另一个插件已经登记了同 id 的面板），以及结构、画布与请求相关的九个码，见[使用手册](./USEGUIDE.md#错误码)。


## 国际化作者支持

- 值引用选择器新增 `RefKind.message`，按命名空间列出各消息目录缺省语言的键及当前语言译文预览，选中后写入 `{ $t: '<命名空间>:<键>' }`。
- 属性面板对 `$t` 值显示消息全名与当前译文；物料与属性名称通过 `descriptorText` 显示 `meta['part.i18n']` 的本地化文字。
