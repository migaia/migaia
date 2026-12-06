# apps/part-console

part 平台的工作坊控制台（5176）。浏览器界面是由天枢生成器根据 `metadata/` 目录下的页面与单元元数据生成的 React 应用，复用 `@migaia/part-plugin-studio` 与 `@migaia/part-plugin-shadcn` 的部件。服务端只做三件事：返回页面、把白名单内的 `/api` 请求原样转发到目录服务、把目录服务的会话换成本站的 Cookie。它不写任何业务规则，也不保存会话。

## 运行

```bash
PART_APP_CLIENT=<console 应用客户端凭据> bun src/main.ts serve --service http://127.0.0.1:5173 --port 5176 [--dev]
```

- 应用客户端凭据由目录服务的 `app-client create --app console` 生成，只能从环境变量 `PART_APP_CLIENT` 或 `--app-client-file <文件>` 二选一给出；两者都没有、两者都给、缺 `--service` 或带未知参数时，打印用法并以退出码 2 结束。凭据只在进程内存里，不写日志、不进页面。
- 启动成功后打印一行 `{ "url": … }`。端口由 `--port` 决定，应用里不写死 5176。
- 目录服务要以 `--app-origin console=<控制台源>` 启动；开发模式下目录服务再加 `--dev`，控制台加 `--dev` 后多一个发件箱页面 `/dev/outbox`。

## 页面

- 路由是 History SPA 路由，服务端对前端路径返回页面壳。邮件里的链接就是路由地址：`/invite/<令牌>`、`/reset/<令牌>`、`/email/<令牌>`。
- 没有会话时打开需要登录的页面，会跳到 `/login?next=<原路径>`，登录后回到原路径。登录、注册、忘记密码与三类邮件链接页面不需要会话，这些页面也不显示顶栏。
- `/` 会在读到账号后换成默认租户 `/t/<租户>`：用户在个人页设定的默认租户（没设定时 `auth.me` 不返回），否则上次使用且仍是成员的租户，否则个人租户。
- 工作坊（`/t/<租户>/w/<工作空间>/p/<项目>/<模块>`）左侧固定十项：概览、页面管理、物料、素材、数据、发布、历史、成员与权限、审计、设置。“页面管理”的“打开页面管理”会先在点击里打开空白标签页，再取一次性进入链接，把标签页导航到 5174。
- 未知路由显示“页面不存在”通知。页面上任何地方报告的错误会以提示条显示。
- 请求失败时，控制台按 `TS-Error-Code` 显示自己的中英文文案；没有该错误码的文案时，显示 `TS-Error-Message` 带来的英文说明；两者都没有时，显示带错误码的通用提示。

## 转发与会话

- 只转发九条路径：服务级、租户级、工作空间级的命令出口与各自的命令清单，头像上传与读取，项目素材字节。其他 `/api` 路径返回 404 `CONSOLE_API_ROUTE_UNKNOWN`；含 `..`、空段或编码后的 `/` 的路径同样处理。
- 非 `GET`、`HEAD` 请求的 `Origin` 必须等于本服务的来源，否则返回 403 `CONSOLE_ORIGIN_REJECTED`，请求不会被转发。
- 浏览器带来的 `Authorization`、`Cookie` 与 `TS-Authorization`、`TS-App-Client`、`TS-Client-*` 头都会被去掉。请求带 `part_console_sid` Cookie 时，上游收到 `TS-Authorization: Session <Cookie 值>` 与 `TS-App-Client`；不带时收到 `TS-Authorization: AppClient <凭据>`。每次转发另带 `TS-Client-Address` 与 `TS-Client-Agent`。
- 目录服务的 `TS-Session-Set`（签发）、`TS-Session-Max-Age`（续期）、`TS-Session-Clear`（清除）只决定 Cookie，不回传给浏览器。Cookie 为 `part_console_sid`，属性 `HttpOnly; Secure; SameSite=Lax; Path=/`，不设 `Domain`。
- 请求体与响应体按流转发，不改写；浏览器断开时上游请求一并中止。目录服务不可达时返回 502 `CONSOLE_UPSTREAM_UNAVAILABLE`，结果未知，不自动重发。

## 页面安全头

页面响应带 `Content-Security-Policy`（不允许内联脚本；页面配置放在 `type="application/json"` 的数据块里）、`Referrer-Policy: no-referrer` 与 `X-Content-Type-Options: nosniff`。

## 错误码

域 `part.console`：`CONSOLE_API_ROUTE_UNKNOWN`、`CONSOLE_ORIGIN_REJECTED`、`CONSOLE_UPSTREAM_UNAVAILABLE`，以及启动时页面包构建失败的 `CONSOLE_BUNDLE_FAILED`（原生 `AggregateError`，构建日志在 `errors`）。
