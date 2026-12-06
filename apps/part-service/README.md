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
| `GET /public/t/:tenant/a/:hash` | 已发布快照引用的素材的公开读取 |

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
