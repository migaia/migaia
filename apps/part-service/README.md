# @migaia/part-service

部件平台的目录服务：租户、工作空间与项目；带存档点、历史与恢复的草稿；带修订的在线物料；素材；由服务端组装的发布。所有改动都经命令出口，只有按内容哈希命名的字节走上传路由。

```bash
bun src/main.ts serve --data ./catalog-data --app-origin console=http://localhost:5176 \
  [--public-base https://catalog.example] [--project-dir <t>/<w>/<p>=<目录>]... [--project-dir <目录>]
printf '%s\n' "$PASSWORD" | bun src/main.ts bootstrap --data ./catalog-data --email a@x.io --name Alice
```

从只有项目一级的旧键布局升级时需要新的数据目录，旧数据不迁移。

## 出口

| 路由 | 用途 |
|---|---|
| `POST /cmd/:name`、`POST /t/:tenant/cmd/:name`、`POST /t/:tenant/w/:workspace/cmd/:name` | 服务级、租户级、工作空间与项目级命令；请求体 `{ input }`，写命令带 `input.idempotencyKey` |
| `GET /commands`、`GET /t/:tenant/commands`、`GET /t/:tenant/w/:workspace/commands` | 调用方在该出口可调用的命令及其 JSON Schema |
| `GET/PUT …/p/:project/tree`、`GET …/tree/blobs/:hash` | 项目源码树同步与增量拉取（`partom pull` / `partom push`） |
| `POST …/p/:project/builds`、`GET …/p/:project/env/:env/artifact` | 隔离构建与环境产物读取（`release.setPublicRead` 打开后无需凭据） |
| `GET …/p/:project/m/:file`、`GET …/p/:project/drafts/m/:file` | 已发布（公开）与草稿的模块字节 |
| `PUT\|GET …/p/:project/assets/:hash` | 素材上传（`TS-Asset-Name`）与项目内读取 |
| `POST …/p/:project/mcp` | MCP：请求体是一条 JSON-RPC 2.0 消息，读者可用。工具在项目当前树的暂存副本上执行。读工具（目录、关系图、契约、检查）对所有读者开放；有项目写权限（与 `PUT …/tree` 相同）的调用者另有写工具（`edit_node`、`edit_unit_config`、`create_unit`、`remove_unit`、`rename`、`edit_integration`），改动的文件以暂存时的版本为基准，经与树推送相同的路径提交（版本冲突检查、审计、推送限流），结果末尾附 `{ "committed": { rev, changed, deleted } }`；`dryRun: true` 只预览；参数 `baseRev` 与当前版本不同、或提交时版本已变，返回工具错误 `PROJECT_REVISION_CONFLICT`，项目不变。没有写权限时写工具返回 `MCP_TOOL_READ_ONLY`；只在本机开发服务器旁有意义的 `graph_focus` 不提供（`MCP_TOOL_LOCAL_ONLY`）；通知返回 `202` |
| `GET /public/t/:tenant/a/:hash` | 已发布快照引用的素材的公开读取 |
| `GET /openapi.json` | 本服务的 OpenAPI 3.1 文档，无需凭据；由命令定义和路由表生成 |
| `GET\|POST\|PUT /demo/admin/…` | 仅 `--dev`：演示用的商品后台数据接口，示例项目 `product-admin` 请求它 |

## 请求头

本服务自己的请求头都以 `TS-` 开头，名字统一定义在 `@migaia/part-contract` 的 `TsHeader`。

| 请求头 | 方向 | 含义 |
|---|---|---|
| `TS-Authorization` | 请求 | 调用方凭据：`Session <id>`、`Bearer <令牌>` 或 `AppClient <密钥>`。标准的 `Authorization` 不读取，留给项目自己的后端 |
| `TS-Request-Id` | 请求与响应 | 一次请求的编号。调用方可自带（8 到 64 位字母、数字、`.`、`_`、`-`），否则由服务生成；每个响应都带 |
| `TS-Error-Code` | 响应 | 失败的错误码，与响应体 `error.code` 相同。前端按它匹配自己的翻译文案 |
| `TS-Error-Message` | 响应 | 失败的英文说明，前端没有对应文案时兜底显示。`%` 和非 ASCII 字符按 UTF-8 百分号编码，用 `decodeHeaderText` 读取；`readTsFailure` 一次读出错误码与解码后的说明 |
| `TS-Asset-Name` | 请求 | 上传素材的文件名（百分号编码） |

`--allow-origin` 列出的来源可以跨域请求。可发送的请求头是 `Content-Type`、`If-None-Match`、`TS-App-Client`、`TS-Asset-Name`、`TS-Authorization`、`TS-Request-Id`；可读取的响应头是 `ETag`、`TS-Error-Code`、`TS-Error-Message`、`TS-Request-Id`。两份名单逐个列出，不使用 `*`；要新增请求头，在 `@migaia/part-contract` 的名单里加一项。

`…` 即 `/t/:tenant/w/:workspace`。旧的 `/p/:project/…` 路由、`token create` 与 `env set` 已删除；`partom env set` 改为调用 `release.setPublicRead`。

## 演示租户（Demo）一键初始化

在本地开发模式下，可以通过以下任一方式将 5 个真实示例项目（`acme/product-admin`、`acme/orders-app`、`acme/ui-lib`、`platform/studio`、`platform/presets`）经由标准 `partom push` 交付链路推送至 `Demo` 租户，并自动触发构建与发布至 `dev` 环境（可重复幂等执行）：

- **方式一（启动参数）：** 在 `serve --dev` 时附加 `--seed-demo`：
  ```bash
  bun src/main.ts serve --dev --seed-demo --data ./data --app-origin console=http://127.0.0.1:5176
  ```
- **方式二（CLI 命令）：** 对已运行的本地目录服务执行：
  ```bash
  partom demo seed --service http://127.0.0.1:4100 --origin http://127.0.0.1:5176
  ```

`serve --dev` 启动时会自动且幂等地初始化 `Demo` 租户（已初始化时自动跳过；如需跳过可加 `--no-seed-demo`）。在 `--dev` 模式下，**所有账号**（包括初始化前已注册与新注册的用户）都会自动获得 `Demo` 租户的只读成员权限，可直接浏览项目图谱、构建、历史、审计、预设与已发布的 `dev` 应用，或将演示项目复制到个人租户下编辑。
