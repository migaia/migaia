# apps/part-editor

part 平台的页面编辑器（5174）。浏览器里的页面是一个 part-host 应用：入口只有三条装配语句，界面全部来自 `@migaia/part-plugin-workbench` 的部件与片段，以及应用自带的三个蓝图（`workbench`、`editor`、`editor-empty`）。服务端只做静态页面、会话 Cookie、命令转发和素材签名地址，不写业务规则。

## 运行

```bash
PART_APP_CLIENT=<editor 应用客户端凭据> bun src/main.ts serve --service http://127.0.0.1:5173 --editor-origin http://127.0.0.1:5174 --port 5174
```

- 凭据先读环境变量 `PART_APP_CLIENT`，没有时读 `--app-client-file <文件>`；它只在进程内存里，不写盘、不打印。凭据由目录服务的 `app-client create --app editor` 生成。
- 目录服务要以 `--app-origin editor=<编辑器源>` 启动，`editor.launch` 才会给出进入链接。

## 进入与会话

- 编辑器没有登录页。用户在工作坊点“打开页面管理”，目录服务给出 `<编辑器源>/launch#ticket=…`。
- 没有会话时，任何地址都返回同一份 404 页面（字节相同）。页面里内联的脚本只在地址带 `#ticket=` 时工作：先从地址里去掉凭证，再 `POST /launch` 兑换，成功后跳到项目的编辑页。
- 兑换成功后，服务端下发 `part_editor_sid` Cookie（`HttpOnly; Secure; SameSite=Strict; Path=/`），有效期取目录服务给出的秒数。浏览器脚本读不到它，页面也从不持有目录服务令牌。
- 每次返回页面或脚本包之前，服务端先用这个 Cookie 调一次 `auth.me`。目录服务说会话已结束时清除 Cookie 并返回 404；目录服务不可达时也返回 404，但不清 Cookie。

## 转发

浏览器只请求同源的 `/api`。允许转发的路径只有：命令出口 `POST /api/t/:tenant/w/:workspace/cmd/:name`、两级命令清单、草稿模块字节、项目素材字节，以及 `auth.me`。其余 `/api` 路径一律返回 404。写请求的 `Origin` 必须等于 `--editor-origin`。浏览器带来的 `Authorization`、`Cookie` 和 `Part-*` 头都会被删掉，换成代用户的三个头。

本地端点：

- `GET /api/session`：当前用户与编辑器范围 `{ user, editor: { tenant, workspace, project, access } }`，不含凭据。
- `POST /api/asset-urls`：为 `{ hashes }` 签发素材地址。

## 素材签名地址

画布和 Preview 窗口不带 Cookie，所以草稿素材用 `/a/<令牌>` 地址。令牌是加密后的范围、素材哈希、会话、预览来源与到期时刻，密钥由应用客户端凭据派生；同一小时内同一素材得到同一地址，重启后地址仍然有效。过期、伪造或格式错误的令牌得到 404 页面。
