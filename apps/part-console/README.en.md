# apps/part-console

The workshop console of the part platform (5176). The page is a part-host application: the entry has three assembly statements, every page is a blueprint bundled with the application, and the interface is made of `@migaia/part-plugin-workbench` `wbf-*` fragments and `@migaia/part-plugin-shadcn` parts; the application writes no parts of its own. The server does three things only: it returns the page, forwards the `/api` whitelist to the catalog unchanged, and swaps the catalog's session for its own cookie. It holds no business rule and keeps no session.

## Running

```bash
PART_APP_CLIENT=<console app client credential> bun src/main.ts serve --service http://127.0.0.1:5173 --port 5176 [--dev]
```

- The app client credential comes from the catalog's `app-client create --app console` and is given by exactly one of `PART_APP_CLIENT` or `--app-client-file <file>`. With neither, both, no `--service` or an unknown argument the usage is printed and the exit code is 2. The credential stays in process memory: it is never logged or sent to the page.
- A successful start prints one `{ "url": … }` line. The port comes from `--port`; 5176 is not hard-coded.
- Start the catalog with `--app-origin console=<console origin>`. In development mode the catalog also takes `--dev`, and the console with `--dev` adds the outbox page `/#/dev/outbox`.

## Pages

- Routes are hash routes and the server answers `/` only. Mail links are route addresses (`/#/invite/<token>`, `/#/reset/<token>`, `/#/email/<token>`), so tokens never reach a server in a request.
- Opening a page that needs a session without one goes to `/#/login?next=<path>` and back after sign-in. Login, sign-up, forgot password and the three mail-link pages need no session and show no header.
- `/` is replaced by the default tenant `/t/<tenant>` once the account is read: the default tenant the user set on the profile page (`auth.me` omits it when none was set), else the last tenant used while still a member, else the personal tenant.
- The workshop (`/t/<tenant>/w/<workspace>/p/<project>/<module>`) has ten fixed navigation items: overview, page management, materials, assets, data, releases, history, members and access, audit, settings. "Open page management" opens a blank tab inside the click, fetches a one-time entry link, then moves the tab to 5174.
- Unknown routes show the "page not found" notice. Errors reported anywhere on the page appear as a toast.

## Forwarding and the session

- Nine routes are forwarded: the service, tenant and workspace command exits and their command lists, the avatar upload and read, and project asset bytes. Other `/api` paths answer 404 `CONSOLE_API_ROUTE_UNKNOWN`, as do paths with `..`, an empty segment or an encoded `/`.
- A request that is not `GET` or `HEAD` must carry this server's origin as `Origin`; otherwise it answers 403 `CONSOLE_ORIGIN_REJECTED` and is not forwarded.
- The browser's `Authorization`, `Cookie` and every `Part-*` header are removed. With the `part_console_sid` cookie the catalog receives `Authorization: Session <cookie value>` and `Part-App-Client`; without it, `Authorization: AppClient <credential>`. Every forward also carries `Part-Client-Address` and `Part-Client-Agent`.
- The catalog's `Part-Session-Set` (issue), `Part-Session-Max-Age` (slide) and `Part-Session-Clear` (clear) only drive the cookie and never reach the browser. The cookie is `part_console_sid` with `HttpOnly; Secure; SameSite=Lax; Path=/` and no `Domain`.
- Request and response bodies are streamed unchanged; a browser disconnect aborts the catalog request. An unreachable catalog answers 502 `CONSOLE_UPSTREAM_UNAVAILABLE`: the outcome is unknown and nothing is retried.

## Page security headers

Page responses carry a `Content-Security-Policy` without inline scripts (the page configuration is a `type="application/json"` data block), `Referrer-Policy: no-referrer` and `X-Content-Type-Options: nosniff`.

## Error codes

Domain `part.console`: `CONSOLE_API_ROUTE_UNKNOWN`, `CONSOLE_ORIGIN_REJECTED`, `CONSOLE_UPSTREAM_UNAVAILABLE`, and `CONSOLE_BUNDLE_FAILED` when the page bundle fails at start (a native `AggregateError` with the bundler logs on `errors`).
