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
| `GET /public/t/:tenant/a/:hash` | Public read of tenant assets |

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
