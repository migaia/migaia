# `@migaia/part-plugin-studio` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is. The editor's interface is made of React parts and needs `@migaia/part-plugin-dom` and `@migaia/part-plugin-react`; sync uses `@migaia/rpc-host` and `@migaia/rpc-plugin-browser`.

## Find by scenario

| Your problem | What to write | Section |
|---|---|---|
| Edit blueprints on the page in development, with no editor in production | `defineProject({ dev })`, `project.plugin({}, { dev })` | [Install as a development member](#install-as-a-development-member) |
| Change the shortcut, open the sidebar by default | `shortcut`, `open` | [Options](#options) |
| Select a part on the page | Alt-click | [Selection and sidebar](#selection-and-sidebar) |
| Take back a wrong edit | undo, redo | [Editing, undo and issues](#editing-undo-and-issues) |
| Read the current page's blueprint | JSON5 view | [JSON5 metadata view](#json5-metadata-view) |
| Hand edits over for review | save as draft | [Drafts](#drafts) |
| Add a theme-token panel to the sidebar | `studio.registerPanel` | [Adding your own panel](#adding-your-own-panel) |
| Edits in the editor appear live on the canvas | `sync.editorOrigins`, `StudioCanvasClient` | [Sync with the editor (canvas)](#sync-with-the-editor-canvas) |
| Build your own property panel | `@migaia/part-plugin-studio/form` | [The `/form` subpath](#the-form-subpath) |

## Install as a development member

A project definition's `dev` lists plugins installed only in development and demo environments:

```ts
export default defineProject({
  name: 'site',
  plugins: [routerPlugin(), sitePlugin],
  dev: [studioPlugin()],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

- When a client entry uses `project.plugin({}, { dev: true })`, the `dev` members install after `plugins`; `project.plugin()` leaves them out. A common form hands the switch to the bundler's development flag, for example `project.plugin({}, { dev: process.env.NODE_ENV !== 'production' })`.
- `partom doctor` and `partom preview` always install the development members; `partom build` and `partom manifest` install them only with `--dev`, so a demo site builds with `--dev` and a production release does not.
- Plugins that depend on the editor's Feature (such as a plugin adding a sidebar panel) also go into `dev`; otherwise they find no editor in production.

The editor loads the `studio` blueprint and mounts the sidebar at the end of `document.body` during its readiness step, and `await host.ready()` waits for that.

## Options

| Option | Default | Effect |
|---|---|---|
| `catalog` | `null` | Catalog service `{ service, project, token? }`; `token` is a function returning the token. With `null`, drafts are not saved |
| `shortcut` | `'Alt+Shift+E'` | Shortcut that shows or hides the sidebar |
| `open` | `false` | Open the sidebar at start |
| `sync` | `{ editorOrigins: [] }` | Canvas sync: `editorOrigins`, `target`, `mountRoot`, `modules`; see [Sync with the editor (canvas)](#sync-with-the-editor-canvas) |

Options can be given at host level `config: { studio: {...} }`, as factory parameters `studioPlugin({...})` or as project parameters `project.plugin({ studio: {...} }, { dev: true })`, each overriding the one before. The token is a function so it can come from the login state instead of being written into configuration.

## Selection and sidebar

- Alt-click an element with a part address on the page to select that node; its blueprint becomes the edit target and an outline is drawn on the page, following scrolling and resizing.
- Before anything is selected, the edit target is the first loaded blueprint other than `studio`.
- The sidebar has five built-in tabs: Tree, Props, Issues, Catalog and Metadata, followed by panels other plugins registered.
- The Catalog tab lists the current catalog by definition kind; when a diagnostics context is set (the remote plugin sets one after installing a version) it also shows the current version.

## Editing, undo and issues

The Props tab's form comes from the selected part's descriptor: `order` in the `editor` hints sets the field order and `variants` become dropdowns; then the props JSON Schema (enums become dropdowns; numbers, booleans, objects and arrays each have a control); finally props the node already has but the descriptor does not describe. The events section lists the part's declared events and common DOM events.

Each change is a set of JSON Patch operations handed to the host's `blueprint.patch`; the host recomputes only the affected addresses and the page updates at once. A change that produces rule errors does not apply, the page stays as it was, and the issues appear in the Issues tab (`STUDIO_PATCH_REJECTED`, not sent to `onError`). The toolbar's undo and redo buttons move between accepted changes.

## JSON5 metadata view

The Metadata tab shows the current target blueprint as JSON5: unquoted keys, syntax highlighting, part titles as comments next to part nodes (for example `// Button`) and effect origins next to event handlers. The view is for reading; it cannot be edited directly.

The same printers are exported for your own interfaces:

```ts
import { printJson5, printJson5Tokens } from '@migaia/part-plugin-studio'

const text = printJson5(host.blueprint.document('site'), {
  title: (tag) => host.catalog.get(tag)?.descriptor.title
})
const tokens = printJson5Tokens(document) // [{ kind: 'key' | 'string' | … | 'comment', text, address? }]
```

`printJson5Tokens` returns typed pieces; the first piece of a node carries `address`, which helps with highlighting and click-to-locate.

## Drafts

The sidebar's "Save draft" submits every blueprint's unsaved changes as one changeset:

- The request is `POST <service>/p/<project>/drafts/changesets` with one entry per blueprint holding its accumulated JSON Patch; when `token()` returns a value it adds `authorization: Bearer <token>`.
- On success the unsaved list is cleared and the result lists a status per blueprint; the draft can then be reviewed in the catalog service or merged into the workspace with `partom pull`.
- On failure it shows `STUDIO_DRAFT_FAILED` and keeps the changes for another try.
- Without `catalog`, saving does nothing.

## Adding your own panel

A panel is a blueprint shown under a sidebar tab. The plugin depends on the editor's `studio` Feature, registers in `onInstall` with the credential the host issued, and revokes when its generation ends:

```tsx
import { definePart, definePartPluginFactory, type IGenerationSignal, type IPluginOwner } from '@migaia/part-host'
import { bindReactComponent } from '@migaia/part-plugin-react'
import { studioPlugin, type IStudioPanelRegistration } from '@migaia/part-plugin-studio'
import { defineFeature } from '@migaia/plugin-host/features'

const tokensPanel = definePart({ id: 'tokens-panel@1', title: 'Tokens panel' })

/** Registers the panel with this generation's credential and revokes it on release. */
function registerTokens(
  features: Readonly<Record<string, unknown>>,
  signal: IGenerationSignal,
  owner: IPluginOwner
): void {
  const studio = features.studio as { registerPanel(registration: IStudioPanelRegistration): () => void }
  const revoke = studio.registerPanel({ owner, id: 'tokens', title: 'Tokens', blueprint: 'tokens-panel' })
  signal.addEventListener('abort', revoke, { once: true })
}

export const tokensPlugin = definePartPluginFactory<'tokens', Record<string, never>>({
  name: 'tokens',
  defaults: {},
  setup: () => ({
    parts: [tokensPanel],
    implementations: [bindReactComponent(tokensPanel, TokensEditor)],
    features: {
      studio: defineFeature((_core, deps: { readonly studio: unknown }) => deps.studio as object, {
        studio: studioPlugin.getFeature('studio')
      } as never)
    },
    onInstall: registerTokens
  })
})
```

- `blueprint` is the id of the panel's blueprint, which must already be loaded (with the remote snapshot, or by `host.blueprint.load`).
- A new generation of the same plugin registering the same id replaces the old entry; another plugin registering the same id throws `STUDIO_PANEL_DUPLICATE`. `owner` must be the credential the host handed the plugin in `onInstall`; a hand-written `{ name }` is rejected (part-host's `OWNER_INVALID`).
- The panel survives the plugin being replaced by `configure`; it disappears when the plugin is removed.

The `studio` Feature also provides `select(address)` (select a node), `open(open?)` (open or close the sidebar) and `controller()` (the editor's controller: `snapshot()`, `subscribe()`, `patch()`, `undo()`, `redo()`, `saveDraft()`, `target()` and more).

## In-site editor interface (blueprint and fragments)

The in-site editor's interface is the `studio` blueprint: a right `sidebar-*`, tool buttons, `tabs-*` tabs and save results, all parts of `@migaia/part-plugin-shadcn`, plus this package's seven fragments and the primitive `studio-panel-outlet@1`. Install `shadcnPlugin()` in the same host; without it the sidebar is not shown (reported once) and the canvas sync still works.

- Fragments: `studio-layer-fields@1` (params `blueprint`, `group`, `layer` or `section`), `studio-behavior-info@1`, `studio-node-inspector@1`, `studio-node-tree@1`, `studio-issue-list@1`, `studio-catalog-overview@1`, `studio-json5-view@1`. Fragments are data; copy one online to take it apart.
- Data comes from single-kind resources (`STUDIO_RESOURCE`); actions are single-purpose effects (`STUDIO_EFFECT`): a field edit runs `studio.field-ops@1`, then `studio.draft-edit@1`; rule issues show next to the field at their path (`data-studio-issue`).
- State lives in the `studio` namespace: `studio.site` (`open`, `tab`, `blueprint`, `saveResults`, `panels`), `studio.draft.<blueprint>`, `studio.assetPick`; the undo and redo buttons bind the derive `studio.current.history@1`.
- Event sources `studio:shortcut` (the shortcut) and `studio:page-select` (Alt-click selection).

## Sync with the editor (canvas)

A site page (or the canvas page `partom preview --editor` generates) becomes the editor's canvas when its `studioPlugin` has `sync`; the two sides talk only over the rpc service `part.studio`:

```ts
studioPlugin({
  sync: {
    editorOrigins: ['https://editor.example.com'], // editor origins allowed to connect; empty means no sync
    target: 'auto', // the parent when framed, else the opener
    mountRoot: 'app', // id of the element `load` mounts into
    modules: (host, modules, definitions, remove) =>
      loadRemoteModuleBytes(host, modules, { shared, data: definitions, remove })
  }
})
```

- One listen-only rpc host per origin; only messages whose source is the target window and whose `event.origin` is that origin are handled, and replies go to that origin only, never `'*'`. `location.ancestorOrigins` and `document.referrer` are never read.
- The canvas provides 14 methods (`STUDIO_SERVICE`): `hello`, `blueprints`, `document`, `load`, `unload`, `patch`, `select`, `modules`, `dropTargets`, `hit`, `endDrag`, `tryResource`, `highlight`, `trace`. `load`, `unload`, `patch`, `select` and `modules` run in arrival order; `hit` is merged into the next animation frame, and earlier requests of the same frame end as `superseded`.
- `version` in `blueprints()` and hit results is a canvas revision bumped by every `load`, `patch` and `unload`; drag results become `stale` when it moves.
- Tokens never reach the canvas: the editor fetches module bytes and pushes them; the canvas verifies and installs them with the injected loader.

The editor side uses `StudioCanvasClient` from `/client`:

```ts
import { StudioCanvasClient } from '@migaia/part-plugin-studio/client'
import { DraftDocument } from '@migaia/part-plugin-studio/edit'

const client = new StudioCanvasClient({ url: 'https://preview.example.com/', onIssues: show })
await client.attach(iframe) // the canvas must have another origin, else STUDIO_CANVAS_NOT_ISOLATED
const draft = new DraftDocument(document, base)
client.track(draft, { mount: true }) // edits apply locally and are pushed asynchronously; replayed whole after reloads
draft.edit(ops)
```

The client works in generations: `attach`, `open`, a canvas reload and `close` end the current one, and its open calls reject with `STUDIO_CANVAS_CLOSED` (reason on `cause`). The first iframe `load` event after `attach` only probes with `hello`; later ones mean a reload: a new rpc host, the last `modules` replayed, then every tracked draft pushed whole. While `modules` runs only the newest `load` waits; it is sent after the modules or rejected with the same error. The `rewrite` option rewrites documents and patches right before every send and the result is never stored; with `expiresAt` the client pushes everything again 15 minutes before the earliest expiry.

## Editor plugin `studioEditorPlugin`

An editor page (such as the workbench) installs `studioEditorPlugin({ sessions: { main: {} }, commands })`, where `commands` is the Feature reference of the command materials' `part.commands`. It is reached only through metadata:

- Parts: `studio-canvas-frame@1` (props `session`, `url`; the canvas iframe carries `data-studio-canvas`) and `studio-drop-line@1` (props `active`, `line`, `legal`, bound to `$state: 'studio.drag.*'`).
- State namespace `studio`: `studio.draft.<blueprint>` (`dirty`, `canUndo`, `canRedo`, `selection`, `removed`), `studio.draftVersion` (the project-level server draft version), `studio.drag`, `studio.canvas.<session>`.
- Effects: `studio.draft-open@1`, `studio.draft-edit@1` (`ops` or one of `insert`, `move`, `copy`, `delete`, `wrap`, `wrapRoot`; result `{ address? }`), `studio.draft-undo@1`, `studio.draft-redo@1`, `studio.draft-select@1`, `studio.draft-remove@1`, `studio.draft-unremove@1`, `studio.draft-close@1`, `studio.draft-save@1`, `studio.draft-checkpoint@1`, `studio.draft-resolve@1`, `studio.draft-restore@1`, `studio.draft-pin@1`, `studio.canvas-open@1`, `studio.canvas-close@1`, `studio.canvas-highlight@1`, `studio.canvas-trace@1`, `studio.canvas-try-resource@1`, `studio.canvas-modules@1`, `studio.drop-check@1`, `studio.material-node@1`, `studio.field-ops@1`.
- Drag and drop: a palette writes `MATERIAL_MIME` (`{ material, revision?, asset? }`) on `dataTransfer`; the event sources `studio:drag-start`, `studio:drag-over`, `studio:drop` and `studio:drag-cancel` emit the drag; placing is a subscription chain on `studio:drop`, by default the constant `STUDIO_DROP_SUBSCRIPTION`.
- Drafts with unsaved operations are registered with the leave guard through `host.forms.track`.

## Structure operations (`/edit`)

`insertOps`, `moveOps`, `copyOps`, `deleteOps`, `wrapOps` (one node or adjacent siblings into a fragment), `wrapRootOps` (a layout becomes the new root) and `materialNode` are pure: a blueprint and addresses in, JSON Patch out, inputs untouched. An unknown address throws `STUDIO_ADDRESS_UNKNOWN`; an illegal structure throws `STUDIO_STRUCTURE_INVALID` with a `StudioStructureReason` `reason`. `DraftDocument` is one blueprint's local draft: local-first edits, undo, redo, `artifact()`, `removal()` and `markSaved(base, version)`.

## The `/form` subpath

`layerForm(layer, entry, context)` builds the fields of the eleven node layers (`props`, `attrs`, `aria`, `data`, `style`, `slots`, `events`, `motion`, `template`, `hooks`, `boundary`; names from part-contract's `NodeLayer`) plus the `node` section (`when`, `form`, `state`) and the `blueprint` section (`title`). `fieldOps`/`fieldEdit` turn one edit (or a reference kind switch, list append or removal) into JSON Patch; keys and JSON with bad syntax write nothing and return a hint. `LinkageOptions` lists only legal options, asking part-contract's exported rule predicates every time. `StudioHook` names the automation hook attributes (`data-studio-layer`, `data-studio-field`, …).

## Hook, part state and transition fields

- The `hooks` layer lists a node's hooks as a list you can append to, remove from and reorder: each item has its name `as` (naming and duplicates checked at once), a hook picker grouped by type (built-in `react.*@1` included) and an args form generated from the hook's args schema; `format: 'element'` args pick from this blueprint's node addresses. `$hook` candidates follow scope: the node first, then its ancestors, the nearest name winning; a `hooks` item's args can read only the items before it.
- The node section's `state` group edits the node's part state: `reducer` lists only the catalog's `defineReducer` definitions and `initial` is a JSON value; the read-only field `eject` shows whether the state ejects to React's `useReducer` or `useState` (part-contract's `planPartState`).
- A subscription group's `transition` lists only the names of `react.transition@1` hooks on the node and its ancestors; clearing it removes the field.
- The canvas `trace` answer carries two runtime values: `partState`, the instance's part state snapshot (read through the host's active part state backend), and `hookState`, the current value of each `react.state@1` on the node by hook name. Hook state exists only at run time; it is never written to the document or saved with a draft.

## Error boundary layer and navigation forms

- The `boundary` layer edits a node's error boundary: `fallback/fragment` picks from the catalog's fragments; `fallback/props` is a form generated from that fragment's parameter schema (without the reserved names `error` and `boundary`); `resetOn` is a list of value references, and a change of any of them resets the boundary automatically. The metadata written back passes the contract's shape check and fragment expansion.
- A subscription's `catch` is a list of steps you can append to, remove from and reorder; a `catch` written as one step is edited in place and becomes a list when a second step is appended.
- The args forms of navigation, the window effects, `part.boundary.reset@1` and `router.submit@1` are generated from the contract's platform effect schemas. The `window` features group of `router.navigate@1` shows only once `target` is set to something other than `_self` (or a `window` value is already written).
- A canvas window must be opened synchronously inside the click: the caller opens it with `part.window.open@1` and hands the handle to `studio.canvas-open@1 { session, url, window }`; `StudioCanvasClient.attachWindow(window)` connects an already open window, and this package's source no longer calls `window.open`.

## State patch and step scheduling forms

- **Patch operation list:** for a step whose handler is `state.patch@1`, the args form is the ordered `ops` list: add (a new item is an empty `set`), remove and drag to reorder. Each item picks its kind and path first and then shows only that kind's fields: `set` has the target (`match`, `index`, `at`), `value` and `update` (derive id and args); `merge` the target and an object value; `remove` only the target; `insert` the value and a position (`before`, `after`, `index`); `move` its `from` and `to`. When the store of the path's namespace has a schema, `match.key` is picked from the array item's fields.
- **`schedule` field:** the handler, every `then` step and every `catch` step have `schedule`: pick the mode first; `task` then shows `priority` and `delay`, `idle` shows `timeout`. The authored form is written back: just the mode string without options, and the field removed for `sync`.
- **Condition of `catch` steps:** a `catch` step has the same `when` condition field as the chain's steps, and its condition may read `$error`.

## Error codes

`STUDIO_PATCH_REJECTED`, `STUDIO_DRAFT_FAILED`, `STUDIO_PANEL_DUPLICATE`, plus `STUDIO_ADDRESS_UNKNOWN`, `STUDIO_STRUCTURE_INVALID`, `STUDIO_CANVAS_NOT_ISOLATED`, `STUDIO_CANVAS_CLOSED`, `STUDIO_MODULES_FAILED`, `STUDIO_MODULES_UNSUPPORTED`, `STUDIO_REQUEST_INVALID`, `STUDIO_RESOURCE_TRIAL_FAILED`, `STUDIO_MATERIAL_UNKNOWN`. The repository's error code registry has the full descriptions.

## Build and verify

Tests run in real Chromium (vitest browser mode); JSON5 printing has a separate Node test.

```bash
pnpm --filter @migaia/part-plugin-studio run fmt
pnpm --filter @migaia/part-plugin-studio run lint
pnpm --filter @migaia/part-plugin-studio run typecheck
pnpm --filter @migaia/part-plugin-studio run test
```


## Binding Messages (`$t`) in the Inspector

Switch any value-reference field to the `message` kind to pick a namespaced message key with a live translation preview.
