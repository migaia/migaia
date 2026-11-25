# apps/part-editor

The part platform page editor (5174). The browser page is a part-host application: its entry has three assembly statements, the interface comes from the parts and fragments of `@migaia/part-plugin-workbench`, and the application ships three blueprints (`workbench`, `editor`, `editor-empty`). The server only serves the page, the session cookie, command forwarding and signed asset addresses; it holds no business rule.

## Run

```bash
PART_APP_CLIENT=<editor app client credential> bun src/main.ts serve --service http://127.0.0.1:5173 --editor-origin http://127.0.0.1:5174 --port 5174
```

- The credential comes from `PART_APP_CLIENT`, else from `--app-client-file <file>`; it stays in process memory and is never written or printed. Create it with the catalog's `app-client create --app editor`.
- Start the catalog with `--app-origin editor=<editor origin>` so `editor.launch` hands out entry links.

## Entry and session

- The editor has no login page. The workshop's "open page management" gives `<editor origin>/launch#ticket=…`.
- Without a session every address answers the same 404 page (identical bytes). Its inline script acts only when the address carries `#ticket=`: it removes the ticket from the address, posts it to `/launch` and goes to the project's editor page.
- A redeemed ticket sets the `part_editor_sid` cookie (`HttpOnly; Secure; SameSite=Strict; Path=/`) with the lifetime the catalog gives. Page scripts cannot read it and the page never holds a catalog token.
- Before any page or bundle the server calls `auth.me` with the cookie. When identity says the session ended it clears the cookie and answers 404; when the catalog is unreachable it answers 404 without clearing the cookie.

## Forwarding

The browser only calls same-origin `/api`. Forwarded paths are the command exit `POST /api/t/:tenant/w/:workspace/cmd/:name`, the two command lists, draft module bytes, project asset bytes and `auth.me`; any other `/api` path answers 404. Writes need `Origin` equal to `--editor-origin`. Browser `Authorization`, `Cookie` and `Part-*` headers are dropped and replaced by the three on-behalf headers.

Local endpoints:

- `GET /api/session`: the user and the editor scope `{ user, editor: { tenant, workspace, project, access } }`, never a credential.
- `POST /api/asset-urls`: signed addresses for `{ hashes }`.

## Signed asset addresses

The canvas and Preview windows send no cookie, so draft assets use `/a/<token>` addresses. A token is the encrypted scope, asset hash, session, preview origin and expiry, with keys derived from the app client credential: the same asset gets the same address within an hour and addresses survive restarts. Expired, forged or malformed tokens get the 404 page.
