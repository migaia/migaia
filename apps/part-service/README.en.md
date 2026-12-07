# @migaia/part-service

Catalog service of a part platform: tenants, workspaces and projects; drafts with checkpoints, history and restore; online materials with revisions; assets; assembled releases. Every change goes through a command exit; only content-addressed bytes use upload routes.

```bash
bun src/main.ts serve --data ./catalog-data --app-origin console=http://localhost:5176 \
  [--public-base https://catalog.example] [--project-dir <t>/<w>/<p>=<dir>]... [--project-dir <dir>]
printf '%s\n' "$PASSWORD" | bun src/main.ts bootstrap --data ./catalog-data --email a@x.io --name Alice
```

Upgrading from the project-only layout needs a new data directory; old keys are not migrated.

## Exits

| Route | Use |
|---|---|
| `POST /cmd/:name`, `POST /t/:tenant/cmd/:name`, `POST /t/:tenant/w/:workspace/cmd/:name` | Service, tenant, and workspace/project commands; body `{ input }`, writes carry `input.idempotencyKey` |
| `GET /commands`, `GET /t/:tenant/commands`, `GET /t/:tenant/w/:workspace/commands` | Commands the caller may call on that exit, with JSON Schemas |
| `GET/PUT …/p/:project/tree`, `GET …/tree/blobs/:hash` | Project source tree sync and incremental pull (`partom pull` / `partom push`) |
| `POST …/p/:project/builds`, `GET …/p/:project/env/:env/artifact` | Isolated builds and environment artifact reads (public when `release.setPublicRead` allows) |
| `PUT\|GET …/p/:project/assets/:hash` | Asset upload (`TS-Asset-Name`) and project read |
| `POST …/p/:project/mcp` | MCP: the body is one JSON-RPC 2.0 message, open to readers. Tools run on a staged copy of the current tree. Read tools (catalog, graph, contracts, check) are open to every reader; callers with project write access (the same as `PUT …/tree`) also get the write tools (`edit_node`, `edit_unit_config`, `create_unit`, `remove_unit`, `rename`, `edit_integration`), whose changed files are committed with the staged revision as the base through the same path as a tree push (revision check, audit, push budget); the result ends with `{ "committed": { rev, changed, deleted } }`. `dryRun: true` only previews. A `baseRev` argument other than the current revision, or a revision that moved before the commit, is the tool error `PROJECT_REVISION_CONFLICT` and leaves the project unchanged. Without write access the write tools return `MCP_TOOL_READ_ONLY`; `graph_focus`, which only works next to a local dev server, is not offered (`MCP_TOOL_LOCAL_ONLY`); notifications get `202` |
| `GET /public/t/:tenant/a/:hash` | Public read of tenant assets |
| `GET /openapi.json` | OpenAPI 3.1 document of this service, no credential; generated from the command definitions and the route table |
| `GET\|POST\|PUT /demo/admin/…` | `--dev` only: sample back office data API that the `product-admin` example requests |

## Headers

The service's own headers start with `TS-`; the names are defined once as `TsHeader` in `@migaia/part-contract`.

| Header | Direction | Meaning |
|---|---|---|
| `TS-Authorization` | request | The caller's credential: `Session <id>`, `Bearer <token>` or `AppClient <secret>`. The standard `Authorization` header is not read; it is left to a project's own backend |
| `TS-Request-Id` | both | Id of one request. The caller may send its own (8 to 64 letters, digits, `.`, `_`, `-`); otherwise the service makes one. Every answer carries it |
| `TS-Error-Code` | response | Code of a failure, equal to `error.code` of the body. A client matches it to show its own translated text |
| `TS-Error-Message` | response | English text of a failure, shown when the client has no text for the code. `%` and non-ASCII characters are percent-encoded UTF-8; read it with `decodeHeaderText`, or read the code and the decoded text together with `readTsFailure` |
| `TS-Asset-Name` | request | File name of an uploaded asset (percent-encoded) |

Origins listed with `--allow-origin` may call the service from a browser. They may send `Content-Type`, `If-None-Match`, `TS-App-Client`, `TS-Asset-Name`, `TS-Authorization` and `TS-Request-Id`, and read `ETag`, `TS-Error-Code`, `TS-Error-Message` and `TS-Request-Id`. Both lists name each header and never use `*`; to add a header, add one entry to the list in `@migaia/part-contract`.

`…` is `/t/:tenant/w/:workspace`. The older `/p/:project/…` routes, `token create` and `env set` are gone; `partom env set` calls `release.setPublicRead`.

## Demo Tenant Seeding

In local development mode, you can populate the `Demo` tenant with all 5 real playground projects (`acme/product-admin`, `acme/orders-app`, `acme/ui-lib`, `platform/studio`, `platform/presets`) through the standard `partom push` delivery path, build each project, and publish to `dev` (idempotent on repeated runs):

- **Option 1 (server flag):** pass `--seed-demo` alongside `--dev`:
  ```bash
  bun src/main.ts serve --dev --seed-demo --data ./data --app-origin console=http://127.0.0.1:5176
  ```
- **Option 2 (CLI command):** run against a live local catalog server:
  ```bash
  partom demo seed --service http://127.0.0.1:4100 --origin http://127.0.0.1:5176
  ```

`serve --dev` automatically and idempotently seeds the `Demo` tenant on start (skipping already-seeded projects; pass `--no-seed-demo` to opt out). In `--dev` mode, **every account** (both pre-existing and newly signed-up users) automatically sees the `Demo` tenant alongside their personal tenant with read-only access (browsing maps, builds, history, audit, presets, and the published `dev` app succeeds; mutating `Demo` returns `403`, and copying a project into their own tenant succeeds).
