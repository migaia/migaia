# @migaia/part-catalog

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
| `PUT\|GET …/p/:project/assets/:hash` | Asset upload (`X-Asset-Name`) and project read |
| `GET /public/t/:tenant/a/:hash` | Public read of tenant assets |

`…` is `/t/:tenant/w/:workspace`. The older `/p/:project/…` routes, `token create` and `env set` are gone; `partom env set` calls `release.setPublicRead`.
