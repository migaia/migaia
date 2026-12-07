# @migaia/part-host

Runtime host of the part platform, built on `@migaia/plugin-host` and `@migaia/reactive`: it assembles plugins, loads blueprints, runs configuration enhancers, keeps scope state and derives, schedules effects and hands trees to a renderer through the render slot. It depends on no DOM or UI framework.

## Start here

An application entry has three steps: create the host, wait until it is ready, mount. Plugins always appear as factory calls, and the project's own plugins form one project definition installed at once with `project.plugin()`:

```ts
// partom.config.ts: every plugin contributing catalog content is a project member
import { defineProject } from '@migaia/part-host'

export default defineProject({ name: 'orders', plugins: [routerPlugin(), ordersPlugin] })
```

```ts
// client entry
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from '../partom.config.ts'

const host = await createPartHost({
  config: { router: { mode: 'history' } }, // host-level options by plugin name
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready() // waits for every plugin that declares readiness (for example the first remote version)
host.mount(document.getElementById('app'), 'orders-page')
```

The entry gets no plugin's Features and needs none; plugins that must be waited for declare `ready` in their definition, and `host.ready()` waits for all of them. A plugin's effective options are layered "plugin defaults ← host `config` ← factory parameters ← project parameters", each overriding the one before; see the [guide](./USEGUIDE.en.md#plugin-factories-and-options).

Static plugins built without a factory (`definePartPlugin`) still work and suit small plugins without options and tests:

```ts
import { createPartHost, defineEffect, definePart, definePartPlugin } from '@migaia/part-host'

const plugin = definePartPlugin({
  name: 'orders',
  parts: [definePart({ id: 'button@1' })],
  effects: [defineEffect({ id: 'open-detail@1', run: (event, ctx) => ctx.state.write('page.detail', event.detail) })]
})

const host = await createPartHost({ plugins: [plugin] })
const { tree, issues } = await host.blueprint.load(blueprint)
```

`load` runs authored rules, applies enhancers per tag, then runs resolved rules; with any error `tree` is `undefined`. `patch` takes JSON Patch operations and re-enhances only affected addresses.

Resolved nodes carry `ariaStates` (aria attribute to state path) and, on template hosts, `template: { itemKey, items, node }`. When `host.dispatch` receives a row-instance address (`…@item:<key>`), it uses the static node's subscription and passes `itemKey` in the effect event.

## Definitions

- `definePart`: structure, behavior groups, events, slots and style hooks.
- `defineEnhancer`: a pure per-tag configuration transform ordered by `after`; cycles are rejected at install.
- `defineDerive`: a pure computation of explicit args, evaluated where it is read; it may be async.
- `defineEffect`: side effects run by event subscriptions; one effect runs in arrival order and `ctx.dispatch` only enqueues.
- `defineResource`: a data resource with parameter, result and command schemas, a load function, cache key and invalidation tags; the host's resource store runs its asynchronous states.
- `defineHook`: a hook a node's `hooks` layer can use (type, args, result, events, actions and the renderer-side `react` function); the host keeps only the result and action tables and does not depend on React. See the [guide](./USEGUIDE.en.md#node-hooks).
- `defineReducer`, `definePartStateBackend`: reducers of part instances' `part` state and the replaceable state backend; `part.dispatch@1` dispatches actions. See the [guide](./USEGUIDE.en.md#part-state-backend).

## Assembly

- `definePartPluginFactory({ name, defaults, schema?, setup })`: defines a plugin factory. Calling the factory only records parameters; at install the host merges options, validates them and calls `setup(options)` to build the plugin content. At runtime `host.configure(name, patch)` rebuilds and replaces it.
- `definePluginGroup` and `defineProject`: plugins installed and removed together; a project definition also carries `dev` members installed only in development, and CLI settings.
- `host.ready()`, `host.readiness()`: one readiness wait for the host and each plugin's readiness state.
- `kinds`, `extensions`, `catalog.byKind`, `catalog.providerOf`: a plugin declares a new definition kind, contributes definitions of it, and the catalog is queried by kind.
- `assertOwner`: Feature registration methods check the credential the host issued to a plugin with it.

## Wiring

Plugins reference each other only through PH `getFeature`: `partCorePlugin.getFeature('catalog' | 'state' | 'effect' | 'diagnostics' | 'renderSlot' | …)`. A renderer plugin registers its factory in `renderSlot` at install; `host.mount(target, blueprintId)` creates one renderer instance per mount.

Runtime errors are reported once through `diagnostics` to `createPartHost({ onError })`. `dispose()` is idempotent and returns the plugin-host disposal result. `host.blueprint.list()`, `document(id)` and `blueprintOf(address)` read the loaded blueprints for tools such as editors.

## Request layer

- `defineHttpApi` and the plugin body's `httpApis`: APIs are data tables; reads become resources, writes become effects, and the assembled transport sends the requests. `defineRequestInterceptor` handles requests in four fixed stages and is registered only at assembly.
- Resource engines: `host.resources` reads and writes through the current engine; `defineResourceEngine` swaps in a TanStack Query, ahooks or other adapter. Core options of the `query` block mean the same on every engine.
- Read modes `default`, `suspense` and `infinite`; `host.resources.modeOf(binding)` and the watch's `mode`, `settled()` and `reset()` are the renderer's suspense and retry seam.
- Seven platform query resources such as `query.fetching@1`, 19 platform query effects, and lifecycle events `query:*`, `mutation:*`, `request:*` (the platform plugin registers the `event-source` kind and the sources; no dom plugin needed).
- Core Feature `reactProviders`: renderers read each plugin generation's root providers and subscribe to changes.

See the [usage guide](./USEGUIDE.en.md#request-layer-interface-tables-interceptors-and-resource-engines).

## Editing and runtime support

Catalog change subscription, blueprint unloading, subscription `when`/`args`/`into`/`then`/`catch`, the default platform plugin `part:platform` (confirm dialog, forms, reads and invalidation), command materials `defineCommandMaterials` and persisted state `persist: 'local'`: see the [guide](./USEGUIDE.en.md#catalog-change-subscription). New codes: `DEFINITION_DUPLICATE`, `CATALOG_LISTENER_FAILED`, `BLUEPRINT_UNLOAD_FAILED`, `DIALOG_UNAVAILABLE`, `FORM_NOT_MOUNTED`, `STATE_PERSIST_FAILED`, `COMMAND_DESCRIPTOR_SKIPPED`, `CHAIN_STEP_FAILED`, `INTO_WRITE_FAILED`, `ARGS_MERGE_SKIPPED`, `COMMAND_INPUT_INVALID`, and for hooks and part state `HOOK_ASYNC_UNDECLARED`, `HOOK_ARGS_INVALID`, `HOOK_FAILED`, `HOOK_EVENT_UNKNOWN`, `HOOK_ACTION_UNKNOWN`, `HOOK_NOT_MOUNTED`, `HOOK_RENDERER_UNSUPPORTED`, `SUBSCRIPTION_QUEUE_FULL`, `STATE_BACKEND_CONFLICT`, `STATE_REDUCER_FAILED`, `TRANSITION_UNSUPPORTED`, `HANDLE_UNKNOWN`.

## Page agent declarations

A node's `agent: { events, describe }` hands the listed events to end-user agents. The check requires `events` to be a list of distinct event names, each with steps in `on`, and `describe` to be text or `$t`; otherwise it reports `AGENT_EVENT_INVALID`. Each event gets a kind from its steps: `write` when they call an effect or resource, change a store or submit a form (branches included), `ui` otherwise. Graph nodes and `graph_node` carry the declaration.

## Part majors and migration

A part's `major` (1 when left out) records the major of its props structure. When it rises, `migrations` holds one declarative step per older major (`rename`, `remove`, `default`, `mapValue`, `renameEvent`); no project code runs. A page node's `partMajor` (1 when left out) records the major it was written for: a node behind reports `PART_MAJOR_OUTDATED`, one beyond reports `PART_MAJOR_UNKNOWN`, and an invalid definition reports `PART_MIGRATION_INVALID`. `migrateProject` rewrites nodes step by step to the current major; if any rewritten node fails the check it returns no page, only the failing addresses. Nodes in project fragments (`fragments/<id>.json`) and layout trees (`defineLayout({ root })`) are checked and migrated the same way: a fragment is rewritten as JSON in the editor's layout, and a layout changes only inside its tree literal, leaving the rest of the source alone; library and plugin fragments are read-only and are not migrated. `defineHook` may also declare `major` and `migrations`, whose operations apply to `args` (`renameEvent` is not allowed); a node's `hooks` entry records the major it was written for in `major` (1 when left out), addressed `<node address>#hook:<as>`, with `HOOK_MAJOR_OUTDATED`, `HOOK_MAJOR_UNKNOWN` and `HOOK_MIGRATION_INVALID`. Nodes and hook entries inserted with `add-node` record the current major. `materialMajors(project)` gives each part and hook its current major and its count of outdated usages; the material center shows both. On the command line, use `partom migrate [--write]`.

## Export as plain code

`ejectProject({ projectDir, outDir })` exports a project as a plain React + Vite project. It copies the project, generates production code and `project-types.d.ts` into `src/.generated` of the copy, follows relative imports from `src/main.tsx` to find the source in use, and deletes the rest (so page JSON, `part.config.ts`, `part.project.json` and other blueprint files are gone). It then writes the compiled `src/app.css`, `index.html`, `vite.config.ts`, `tsconfig.json` and a `package.json` listing installed versions. Store, derive, effect, resource, message and project part source is kept as written; the generated code still imports `@migaia/part-runtime` and plugin runtimes from npm. The ejected generated modules must equal a production generation of the original project byte for byte, else `EJECT_OUTPUT_DIVERGED`. A non-empty output folder (`EJECT_OUT_NOT_EMPTY`) and a project with problems (`METADATA_PROBLEMS`) write nothing; a kept file importing a file outside the project by relative path (`EJECT_IMPORT_OUTSIDE`) and a package whose version cannot be found (`EJECT_DEPENDENCY_UNRESOLVED`) remove what was written. On the command line use `partom eject --out <dir>`.

## Flows and Feature providers

`defineFlow` (`flows/<id>.ts`) writes a flow framework: the `start` step and, in `steps`, the Features each step needs (`features`) and its transitions (`next: [{ to, when? }]`, where `when` is a derive id; the first one that holds wins). Plugins provide Features in `features: { name: { modulePath, exportName } }`; a project-local plugin is listed as `plugins: ['./plugins/<name>']`. A flow is enabled when every Feature it needs is provided: `flowStatus(project, unit)` returns `{ enabled, missing: [{ step, feature }] }`, the graph's `flow:<id>` node carries the same, and the editor's inspector shows the missing capabilities. Being disabled is a state, not a check error; a malformed flow (no steps, a missing target or condition, a repeated Feature) reports `FLOW_INVALID`. Generated code imports each Feature an effect declares from its provider into `ctx.features`; a declared Feature without a provider reports the warning `FEATURE_NOT_PROVIDED`. This version is the framework only, without an execution engine.

## Slice updates and effect scheduling

- Platform effect `state.patch@1`: ordered `set`, `merge`, `remove`, `insert`, `move` operations, array items located by `match: { key, value }`, the whole list one transaction written and notified once; new values from old ones through a sync derive's reserved argument `previous`. The pure function `applyStatePatch` is the one implementation of structural sharing.
- `defineStateStore`'s `actions`: each action is registered as the effect `store.<namespace>.<action>@1`.
- A step's `schedule` (`sync`, `microtask`, `task`, `frame`, `idle`, `yield`) and the scheduler service `part:scheduler` (`IPartScheduler`, `defineScheduler`; the default needs no browser, the browser one is in `@migaia/part-plugin-dom`).

See the [guide](./USEGUIDE.en.md#slice-updates-statepatch1).

## Global errors

The host's single error exit tags every report with an origin and an address; `onError(error, { source, address })` connects a reporting service, and metadata subscribes to the platform event `part:error` to show a toast (dispatched only to mounted root blueprints, at most 20 times a second). Plugins can push their own state straight to resource readers with `host.resources.setData`. See the [guide](./USEGUIDE.en.md#the-global-error-exit-and-parterror).

## Error codes (source `part.host`)

`ERROR_EVENTS_DROPPED`, `BOUNDARY_RENDERER_UNSUPPORTED`, `ROUTER_ENGINE_CONFLICT`, `CATALOG_CONFLICT`, `ENHANCER_CYCLE`, `ENHANCER_MUTATED_INPUT`, `DERIVE_ASYNC_UNDECLARED`, `DERIVE_ARGS_INVALID`, `EFFECT_FAILED`, `RENDERER_MISSING`, `RENDERER_DUPLICATE`, `HOST_DISPOSED`, `BLUEPRINT_UNKNOWN`, `MODIFIER_PLACEMENT_MISMATCH`, `RESOURCE_UNKNOWN`, `RESOURCE_COMMAND_UNKNOWN`, `MODEL_UNKNOWN`, `ARGS_INVALID`, `EFFECT_FORBIDDEN`, `EFFECT_ISOLATION_UNAVAILABLE`, `STATE_STORE_INVALID`, `STATE_NAMESPACE_UNKNOWN`, `STATE_STORE_CONFLICT`, `STATE_STORE_CREATE_FAILED`, `STATE_STORE_READ_FAILED`, `STATE_STORE_WRITE_FAILED`, `STATE_EQUALS_FAILED`, `STATE_STORE_DISPOSE_FAILED`, `STATE_STORE_ROLLBACK_FAILED`, `PLUGIN_OPTIONS_INVALID`, `PLUGIN_GROUP_CONFLICT`, `HOST_NOT_READY`, `HOST_READY_TIMEOUT`, `PLUGIN_READY_FAILED`, `KIND_CONFLICT`, `OWNER_INVALID`, `PROJECT_PARAMS_UNKNOWN`, and the slice update and scheduling codes `STATE_PATCH_INVALID`, `STATE_PATCH_TARGET_MISSING`, `STATE_PATCH_FAILED`, `STATE_STORE_ACTION_INVALID`, `STATE_STORE_ACTION_FAILED`, `SCHEDULER_CONFLICT`, `SCHEDULE_FALLBACK`. See the [guide](./USEGUIDE.en.md#error-codes) for their meaning. Errors thrown while a plugin installs are wrapped by plugin-host as `PLUGIN_INSTALL_FAILED` with the original on `cause`.


## Internationalization (i18n) Runtime

- `defineMessages({ namespace, default, locales, errors? })` defines per-namespace inline or lazy message catalogs and host-level `(source, code) -> key` error mappings; register via `definePartPlugin({ messages })`.
- `defineLocales({ default, supported, detect?, persist? })` configures supported locales, default locale, browser detection, and optional local persistence (`i18n.locale`); register via `definePartPlugin({ locales })`.
- `host.i18n` and `ctx.i18n` expose `locale()`, `requested()`, `supported()`, `setLocale(tag, signal?)`, `t(name, args?)`, `load(namespace, locale)`, and `namespaces()`.
- Platform effect `part.locale.set@1` preloads catalogs and switches locales without remounting; platform derive `part.i18n.error@1` maps error cause chains via call-site `keys`, the host error table, or `fallback`.
