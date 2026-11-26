# @migaia/part-catalog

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
| `PUT\|GET …/p/:project/assets/:hash` | 素材上传（`X-Asset-Name`）与项目内读取 |
| `GET /public/t/:tenant/a/:hash` | 已发布快照引用的素材的公开读取 |

`…` 即 `/t/:tenant/w/:workspace`。旧的 `/p/:project/…` 路由、`token create` 与 `env set` 已删除；`partom env set` 改为调用 `release.setPublicRead`。
