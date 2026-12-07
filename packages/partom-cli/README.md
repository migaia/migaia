# @migaia/partom-cli

`partom` 命令：检查 part 项目（`doctor`），在本机预览蓝图（`preview`），从现有组件提取 part 定义草稿、把页面转成蓝图（`extract`），从 OpenAPI 生成数据层（`import`），生成类型（`types`）。用 Bun 编写。

```text
partom doctor [--rendered] [--only <address>] [--browser <path>] [--json [--blueprints]] [--config <path>]
partom preview [<id|file>] [--port <n>] [--config <path>]
partom extract <files...> --out <dir> [--probe] [--verify] [--browser <path>]
partom extract --usage <pages...> --parts <dir> --out <dir>
partom import <openapi.json|yaml> --out <dir>
partom types [--out <file>] [--check] [--config <path>]
partom browser install
partom --version
```

退出码：0 无 error；1 有 error 或有差异；2 配置、项目依赖或环境错误。

## 项目配置

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import type { IPartomSettings } from '@migaia/partom-cli'

export default defineProject({
  name: 'orders',
  plugins: [appPlugin], // 往目录提交内容的插件
  dev: [studioPlugin()], // 只在开发与演示环境安装的插件，可省略
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] } satisfies IPartomSettings
})
```

`partom.config.ts` 默认导出 `defineProject` 的结果。客户端入口装的是同一个定义（`project.plugin()`），所以 CLI 检查、构建时看到的目录与浏览器里的宿主一致。CLI 设置放在 `partom` 键里：`blueprints`（蓝图文件的 glob）、`release`（发布）、`extract`（提取）。蓝图文件可以是 `.blueprint.json`，也可以是 `.blueprint.json5`（允许注释、尾逗号和不带引号的键）。

`@migaia/part-*`、`react`、`react-dom` 和 `@ui-sdk/core`（`0.1.0-beta.7`）都从被检查的项目解析，可执行文件里不打包它们，从而保证 plugin-host 与 React 各只有一份。

## doctor

- 默认运行 authored 与 resolved 两个阶段的全部规则。
- `--rendered` 在真实无头浏览器中挂载没有静态错误的蓝图：对声明了 `pattern` 的 part 运行 ui-sdk 的 `checkPattern`，对有层级的 part 打开再按 Esc 关闭，检查焦点没有落到 `body` 或 `inert` 区域、id 引用有效。浏览器依次取 `--browser`、`PARTOM_BROWSER`、本机 Chrome、`partom browser install` 安装的 Chromium；显式路径不存在时直接报错，从不静默下载。
- `--json` 输出 `{ issues, rendered }`，问题的 `cause` 只保留 name、message、source、code；加 `--blueprints` 时再输出每份蓝图的 `{ id, file, issues }`。

## migrate

`partom migrate [--project <dir>] [--write]` 把按旧主版本写成的页面、项目片段与布局树节点及 hook 条目改写到当前主版本（规则见 `@migaia/part-host` README 的“part 主版本与迁移”）。不带 `--write` 只列出将改写的文件与节点；带 `--write` 写文件。改写结果没通过检查时输出 `PART_MIGRATION_FAILED` 与失败地址，不写任何文件，退出码为 1。改写后的页面按编辑器的写法输出（两空格缩进的 JSON），项目若用格式化工具，写完再格式化一次。

## eject

`partom eject [--project <dir>] --out <dir>` 把项目导出为普通的 React + Vite 项目（规则见 `@migaia/part-host` README 的“导出为普通代码”），输出 `{ ok, outDir, files, dependencies, devDependencies }`。输出目录必须不存在或为空；缺 `--out` 报 `USAGE_INVALID`。导出后在输出目录运行 `npm install` 与 `npm run build`。

## skill

`partom skill [--project <dir>]` 打印给 Coding Agent 的项目工作流摘要（地址写法、MCP 工具、CLI 命令）；`--out <文件>` 把它写进文件。`--dir <目录>` 写出完整的 skill 目录：`SKILL.md`（带 `name`、`description` 头的入口与参考清单）、`references/authoring.md`（怎样写元数据：每类元数据放哪个文件、用哪个 `defineXxx`、页面 JSON 的字段与绑定写法、`partom check` 强制的规则，并指向本项目可照抄的现有文件）、`references/<类型>.md`（每类单元一份，每个单元给出地址、标题、来源文件与契约：有输入输出时给输入输出，否则给声明的配置，与 MCP `contract_get` 相同）、`references/commands.md`（目录服务全部命令的说明）和 `llms.txt`。`references/` 每次整体重建，目录里的其他文件不动；`--out` 与 `--dir` 不能同时给出（`USAGE_INVALID`）。项目改动后重新运行即可更新。

## flows

`partom flows [--project <dir>]` 以 JSON 列出每个流程是否启用，以及哪一步缺少哪个 Feature（规则见 `@migaia/part-host` README 的“流程与 Feature 提供方”）。流程未启用不算失败，退出码为 0。

## preview

在 `127.0.0.1` 起一个只读服务（默认从 4400 端口起找空闲端口，`--port` 指定），首页列出配置里的全部蓝图，`/b/<id>` 用项目自己的插件挂载一份；给出 id 或文件路径时额外打印它的地址。文件变化后自动重新检查、重新打包并刷新页面；蓝图的 doctor 问题显示在页面右下角的浮层里，有 error 时不挂载。按 Ctrl+C 结束。

## extract

用 oxc 静态解析 shadcn 风格组件：导出的组件、props、`cva` 变体、事件回调、slot，以及从 Radix 与 cmdk 的导入推测 `pattern`。输出每个组件一份 `definePart` + `bindReactComponent` 草稿和 `report.json`。生成代码只接受合法标识符，字符串一律以 JSON 字面量写入。`--probe` 按每个变体值渲染并记录 DOM；`--verify` 比较原组件与经 part 宿主渲染的结果。表单控件按固定规则推断字段协议；shadcn `form.tsx` 生成五个不依赖 react-hook-form 的替代 part；TanStack `data-table.tsx` 生成绑定 resource 的 `data-table@1`。报告的 `summary` 统计无不确定项的组件数与 pattern 检查结果。

`--usage` 把页面 JSX 转成蓝图、初始状态插件、effect 草稿、原生元素 part 与黑盒 part，详见 [使用手册](./USEGUIDE.md#把页面转成蓝图)。

## import 与 types

`import` 从 OpenAPI 3.x 写出 JSON 数据：每个标签一份接口表 `resources/<标签>.http-api.json`，每个模型一份 `models/<名字>.json`，不生成代码。项目在插件体里用 `httpApis: [defineHttpApi(表)]` 装接口表、用 `models` 装模型，再装一个 HTTP 传输（如 `httpFetchPlugin()`），见 [USEGUIDE](./USEGUIDE.md#从-openapi-生成数据层)。`types` 生成 `partom-env.d.ts`。生成文件带归属标记，改过的文件不会被覆盖。

## 请求层

`partom` 在三处接触请求层：

- **导入：** `partom import` 把 OpenAPI 写成 `http-api` 接口表与模型 JSON（上一节），请求由宿主组装、经传输插件发出，项目里不出现生成的请求代码。
- **检查：** `partom doctor` 对目录里的每张接口表运行契约的接口表检查（`http-api.operation`：`params` 名不在 `args` 里、路径占位缺参数、读带 `invalidates` 或写带 `tags`；引擎块里未登记或不属于当前引擎的命名空间字段报 `query.engine-field`），蓝图里的 `query` 块与 `$request` 引用由 `query.engine-field`、`query.callback-ref`、`request.ref-scope` 等规则检查。
- **远端模块：** 请求拦截器只能在应用装配时注册；`partom remote build` 遇到 `defineRequestInterceptor` 的导入或调用报 `remote.interceptor`，入口构建失败。远端 reducer（`defineReducer`）按种类 `reducer` 列出，契约测试对每个声明的 action 类型双调 `reduce` 检查纯度（`remote.impure`）。

写法见 [USEGUIDE 的请求层一节](./USEGUIDE.md#请求层)。

## build、manifest、publish、pull

`partom.release` 启用发布链路：`partom build` 从打了 tag 的提交构建版本快照与远端模块；`partom manifest` 生成客户端模块（能力清单、共享运行时、按需加载的 part 与内联蓝图，可检查体积预算）；`publish`、`promote`、`rollback`、`history` 操作目录服务的环境；`pull`、`push` 与编辑器草稿同步。`build` 与 `manifest` 默认只装项目的 `plugins`，加 `--dev` 时连同 `dev` 成员一起装（演示站这样构建）。发布配置需要 `release.tenant`、`release.workspace` 与 `release.project`，命令经目录服务的命令出口执行；`partom build` 另写出完整描述清单 `descriptors.json`，由 `publish` 上传；`partom env set --env <env> --public-read true|false` 调用 `release.setPublicRead`。令牌（个人访问令牌）只从 `PARTOM_TOKEN` 读取。见 [USEGUIDE](./USEGUIDE.md#发布与同步)。

## 单文件可执行

```bash
pnpm --filter @migaia/partom-cli run build:exe
```

`build:exe` 先把 doctor 打成单文件 `dist/doctor-runner.js`，再把它嵌进可执行文件。Bun 编译模式解析不到项目里带作用域的符号链接包（`@migaia/*`、`@ui-sdk/*`），所以可执行文件运行 `doctor` 时，把 runner 写到系统临时目录，再以 `BUN_BE_BUN=1` 启动自己，作为普通 Bun 运行它。用户机器不需要另装 Bun，退出码与源码运行相同。`extract --probe`、`--verify` 用 `Bun.build` 打包检查页，可执行文件可直接运行。
