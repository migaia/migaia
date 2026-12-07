# @migaia/partom-cli

The `partom` command checks part projects (`doctor`), previews blueprints (`preview`), drafts part definitions from existing components and converts pages to blueprints (`extract`), generates the data layer from OpenAPI (`import`) and generates types (`types`). It is written for Bun.

```text
partom doctor [--rendered] [--only <address>] [--browser <path>] [--json [--blueprints]] [--config <path>]
partom preview [<id|file>] [--port <n>] [--config <path>]
partom extract <files...> --out <dir> [--probe] [--verify] [--browser <path>]
partom extract --usage <pages...> --parts <dir> --out <dir>
partom import <openapi.json|yaml> --out <dir>
partom types [--out <file>] [--check] [--config <path>]
partom browser install
partom --version
```

Exit codes: 0 no error; 1 errors or differences; 2 configuration, project dependency or environment error.

## Project config

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import type { IPartomSettings } from '@migaia/partom-cli'

export default defineProject({
  name: 'orders',
  plugins: [appPlugin], // plugins contributing catalog content
  dev: [studioPlugin()], // plugins installed only in development and demo environments; optional
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] } satisfies IPartomSettings
})
```

`partom.config.ts` default-exports the result of `defineProject`. The client entry installs the same definition (`project.plugin()`), so the catalog the CLI sees when checking and building is the one the host in the browser sees. CLI settings live under the `partom` key: `blueprints` (globs of blueprint files), `release` (releases) and `extract` (extraction). Blueprint files may be `.blueprint.json` or `.blueprint.json5` (comments, trailing commas and unquoted keys allowed).

`@migaia/part-*`, `react`, `react-dom` and `@ui-sdk/core` (`0.1.0-beta.7`) are resolved from the checked project, never bundled into the executable, so there is one plugin-host and one React.

## doctor

- By default it runs every rule in the authored and resolved phases.
- `--rendered` mounts blueprints without static errors in a real headless browser: parts claiming a `pattern` go through ui-sdk's `checkPattern`; layered parts are opened and closed with Escape while focus (not on `body`, not in `inert` content) and id references are checked. The browser comes from `--browser`, then `PARTOM_BROWSER`, then local Chrome, then the Chromium installed by `partom browser install`; an explicit path that does not exist fails without fallback, and nothing is downloaded silently.
- `--json` prints `{ issues, rendered }`; an issue's `cause` keeps only name, message, source and code. With `--blueprints` it also prints `{ id, file, issues }` for each blueprint.

## migrate

`partom migrate [--project <dir>] [--write]` rewrites nodes in pages, project fragments and layout trees, and hook entries, written for an older major to the current major (rules in the "Part majors and migration" section of the `@migaia/part-host` README). Without `--write` it only lists the files and nodes it would rewrite; with `--write` it writes them. When the result fails the check it prints `PART_MIGRATION_FAILED` with the failing addresses, writes no file and exits with 1. Rewritten pages use the editor's layout (JSON with two-space indent); projects that use a formatter should run it afterwards.

## eject

`partom eject [--project <dir>] --out <dir>` exports the project as a plain React + Vite project (rules in the "Export as plain code" section of the `@migaia/part-host` README) and prints `{ ok, outDir, files, dependencies, devDependencies }`. The output folder must not exist or be empty; a missing `--out` reports `USAGE_INVALID`. Run `npm install` and `npm run build` in the output folder afterwards.

## skill

`partom skill [--project <dir>]` prints the project workflow summary for coding agents (address forms, MCP tools, CLI commands); `--out <file>` writes it to a file. `--dir <folder>` writes the whole skill folder: `SKILL.md` (the entry with a `name` and `description` header and the list of references), `references/authoring.md` (how to write metadata: the file and `defineXxx` factory of each kind, page JSON fields and binding forms, the rules `partom check` enforces, and this project's own files to copy from), `references/<kind>.md` (one per unit kind; each unit has its address, title, source file and contract: its input and output when it has them, else its declared config, as the MCP tool `contract_get` returns), `references/commands.md` (every catalog service command) and `llms.txt`. `references/` is rebuilt as a whole each time and other files in the folder stay; `--out` and `--dir` together are `USAGE_INVALID`. Run it again after the project changes.

## flows

`partom flows [--project <dir>]` prints, as JSON, whether each flow is enabled and which step lacks which Feature (rules in the "Flows and Feature providers" section of the `@migaia/part-host` README). A disabled flow is not a failure; the exit code is 0.

## preview

Starts a read-only server on `127.0.0.1` (the first free port from 4400, or `--port`). The home page lists every blueprint of the config, and `/b/<id>` mounts one with the project's own plugins; given an id or file path, the command also prints that blueprint's URL. File changes re-run the checks, rebuild the page and reload it; the blueprint's doctor issues appear in an overlay at the bottom right, and a blueprint with errors is not mounted. Stop it with Ctrl+C.

## extract

It parses shadcn-style components with oxc: exported components, props, `cva` variants, event callbacks, slots, and a `pattern` guess from Radix and cmdk imports. It writes one `definePart` + `bindReactComponent` draft per component and `report.json`. Generated code accepts only valid identifiers and writes every string as a JSON literal. `--probe` renders each variant value and records the DOM; `--verify` compares the original component with its rendering through a part host. Form controls get a field protocol by fixed rules; shadcn's `form.tsx` becomes five substitute parts without react-hook-form; a TanStack `data-table.tsx` becomes the resource-bound `data-table@1`. The report's `summary` counts clean components and pattern checks.

`--usage` converts page JSX into blueprints, a state seed plugin, effect drafts, native-element parts and black-box parts; see the [guide](./USEGUIDE.en.md#convert-pages-to-blueprints).

## import and types

`import` writes JSON data from OpenAPI 3.x: one interface table `resources/<tag>.http-api.json` per tag and one `models/<name>.json` per model, with no generated code. A project installs the tables with `httpApis: [defineHttpApi(table)]` and the models with `models` in a plugin body, plus an HTTP transport such as `httpFetchPlugin()`; see [USEGUIDE](./USEGUIDE.en.md#generate-the-data-layer-from-openapi). `types` generates `partom-env.d.ts`. Generated files carry an ownership marker, so files edited by hand are never overwritten.

## Request layer

`partom` touches the request layer in three places:

- **Import:** `partom import` writes OpenAPI as `http-api` interface tables and model JSON (previous section); the host assembles requests and a transport plugin sends them, so a project holds no generated request code.
- **Checks:** `partom doctor` runs the contract's interface-table check on every table in the catalog (`http-api.operation`: a `params` name missing from `args`, a path placeholder without a parameter, a read with `invalidates` or a write with `tags`; a namespace field in an engine block that is unregistered or belongs to another engine reports `query.engine-field`). `query` blocks and `$request` references in blueprints are checked by rules such as `query.engine-field`, `query.callback-ref` and `request.ref-scope`.
- **Remote modules:** request interceptors are registered only when the application is assembled; `partom remote build` reports `remote.interceptor` for an import or a call of `defineRequestInterceptor`, and that entry fails. A remote reducer (`defineReducer`) is listed with kind `reducer`; the contract test runs `reduce` twice per declared action type to check that it is pure (`remote.impure`).

See the [request layer section of the USEGUIDE](./USEGUIDE.en.md#request-layer).

## build, manifest, publish, pull

`partom.release` enables the release chain: `partom build` builds the version snapshot and remote modules from a tagged commit; `partom manifest` generates the client module (capability manifest, shared runtime, on-demand parts and inlined blueprints, with optional size budgets); `publish`, `promote`, `rollback` and `history` work on catalog environments; `pull` and `push` sync with the editor draft. `build` and `manifest` install only the project's `plugins` by default and add the `dev` members with `--dev` (as a demo site builds). The release config needs `release.tenant`, `release.workspace` and `release.project`, and the commands go through the catalog's command exit; `partom build` also writes the complete descriptor manifest `descriptors.json`, which `publish` uploads; `partom env set --env <env> --public-read true|false` calls `release.setPublicRead`. The token (a personal access token) comes only from `PARTOM_TOKEN`. See the [guide](./USEGUIDE.en.md#release-and-sync).

## Single executable

```bash
pnpm --filter @migaia/partom-cli run build:exe
```

`build:exe` first bundles doctor into one file, `dist/doctor-runner.js`, and embeds it in the executable. Bun's compiled mode cannot resolve scoped, symlinked project packages (`@migaia/*`, `@ui-sdk/*`), so for `doctor` the executable writes the runner to the system temp directory and starts itself with `BUN_BE_BUN=1` to run it as plain Bun. No separate Bun install is needed, and exit codes match a source run. `extract --probe` and `--verify` bundle their check page with `Bun.build` and run directly in the executable.
