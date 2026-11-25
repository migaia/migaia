# `@migaia/part-contract` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is for. The package holds only plain data and pure functions; the examples below run in Node, Bun and browsers.

## Find by scenario

| Problem                                              | API                                    | Section                                                               |
| ---------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------- |
| Confirm a blueprint is well formed before saving     | `parseBlueprint`                       | [Confirm a blueprint before saving](#confirm-a-blueprint-before-saving) |
| Give the same issue list on the server and in the editor | `createRuleEngine`, `builtinRules` | [The same issue list everywhere](#the-same-issue-list-everywhere)     |
| Declare data models, resource bindings and form fields | `defineModel`, `checkModels`         | [Declare data models](#declare-data-models-resource-bindings-and-form-fields) |
| Turn a team convention into a rule                   | `defineRule`                           | [Turn a convention into a rule](#turn-a-convention-into-a-rule)       |
| Find a node from an address, list rows included      | `createAddressIndex`, `resolveAddress` | [Find a node from an address](#find-a-node-from-an-address)           |
| Define arguments with zod and get JSON Schema too    | `toCatalogSchema`, `assertNoTransform` | [Define arguments with a schema library](#define-arguments-with-a-schema-library) |
| Build a version snapshot, check a client's capabilities, merge drafts | `collectDefinitions`, `checkDelivery`, `mergeBlueprint` | [Release, delivery and merge](#release-delivery-and-merge) |

## Confirm a blueprint before saving

A blueprint is JSON. `parseBlueprint` checks its structure (`id`, `version`, and each node's `tag`, `facets`, `children`, `template`) and that no parent has two children with the same address. It returns a deeply frozen copy, or throws `BLUEPRINT_INVALID` or `ADDRESS_DUPLICATE`. It does not consult a catalog, so it cannot know whether a tag exists; rules do that.

```ts
import { parseBlueprint } from '@migaia/part-contract'

const blueprint = parseBlueprint({
  id: 'orders',
  version: 1,
  root: {
    tag: 'page@1',
    id: 'orders',
    children: [
      { tag: 'button@1', id: 'refresh', facets: { events: { click: { handler: 'reload@1' } } } }
    ]
  }
})
```

## The same issue list everywhere

The rule engine takes a rule list and a catalog view. The view has three methods: `get(id)` returns a descriptor, `majors(name)` returns the available major versions, and `writesFor(tag)` returns the fields enhancers declare they write. The host, the CLI and editors all implement this view, so they report the same issues.

```ts
import { createRuleEngine } from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

const engine = createRuleEngine({ rules: builtinRules, catalog })
for (const issue of engine.run('authored', blueprint))
  console.log(issue.severity, issue.rule, issue.address, issue.path)
```

`authored` checks the raw blueprint; `resolved` checks it after enhancement. In the `authored` phase a field an enhancer declares in `writes` counts as provided, so a required prop that an enhancer fills in is not reported. When a rule throws, the engine records a `RULE_FAILED` issue with the original error on `cause`, and the other rules still run.

The 37 built-in rules cover html, aria, slot, catalog, style, event, flow, behavior, layout, resource, field and security. For example:

- `event.modifier-exists`, `event.modifier-kind`, `event.modifier-placement`, `event.modifier-duplicate`: a referenced modifier must be in the catalog, must declare the subscribed event kind (component callbacks take no modifiers), at most one modifier may move the listener and none on template rows, and an id may appear once per subscription.
- Fragments: `expandFragments(blueprint, catalog)` replaces every node whose tag names a fragment by the fragment's subtree, substitutes `{ $prop }` placeholders with the usage's props and inserts slot fills at `{ $slot }`; slot nodes keep their authored address `<usage>/slot.<name>/<segment>`. It reports `fragment.prop-missing` and `fragment.slot-unknown`, and throws `FRAGMENT_CYCLE`, `FRAGMENT_TOO_DEEP` (16 levels) and `FRAGMENT_TOO_LARGE` (10000 nodes).
- Source classes: `StateSource` has four fixed classes, `context`, `signals`, `props` and `resource`. `page`, `section` and `$route` are `context`, `part` is `signals`, `$prop` and `$item` are `props`, `$resource` is `resource`; an external store declares `context` or `signals` when registered (`IStoreDescriptor.source`). `referenceSource(ref, stores)` gives the class of a value reference. Rule `state.source-write` checks a subscription's `into` and the literal path of `part.set-state@1`: `props` and `resource` are read-only, `signals` may only be written under the part's own address (`<namespace>.<address>`), and `context` writes stay governed by the effect's `state` grants.
- `behavior.no-zindex`: a blueprint cannot set `z-index`; `behavior.layer` decides layering.
- `layout.single-main`, `layout.region-unknown`, `layout.size-range`: a blueprint has at most one outermost layout (a layout placed inside another layout's region does not count), because only the outermost layout's `main` region becomes the page's `main` landmark; a blueprint may only fill regions the layout has; `props.sizes` may only set initial widths of resizable regions, inside that region's `min` and `max`.

## Declare a layout

A layout is a part with `behavior.layout`. Regions are slots: a blueprint fills them with `facets.slots.<region>`. Each region declares a landmark (which decides whether it renders as `header`, `nav`, `main`, `aside`, `footer` or `section`; the mapping is `LandmarkElement`), an optional size, whether it can be resized, and the container width in pixels below which it collapses into a drawer.

```ts
const layout = {
  direction: 'row',
  regions: [
    { name: 'nav', landmark: 'navigation', label: 'Main navigation', resizable: true,
      size: { default: 240, min: 160, max: 480 }, collapseBelow: 720 },
    { name: 'content', landmark: 'main' }
  ]
}
```

`validateDescriptor` rejects the following with `DESCRIPTOR_INVALID`: duplicate region names, a main region count other than one, a resizable region without a pixel default or `min`/`max`, a default outside the range, a collapsible `main`, a collapsible region without `label`, and a repeated landmark where some region lacks `label`. A layout node in a blueprint accepts the three props listed in `LayoutProp`: `sizes` (initial widths of resizable regions), `labels` (region label overrides, for localisation) and `skipLabel` (text of the skip-to-main link).

## Declare data models, resource bindings and form fields

`defineModel` declares a backend-neutral data model: a field schema (a Standard Schema; the catalog stores its JSON Schema, or the one you pass as `jsonSchema`), the primary key `key`, display hints `display` (label, a format from `ModelFieldFormat`, enum labels) and `relations` to other models. Fields named in the key, hints and relations must be in the schema's `properties`, otherwise `DESCRIPTOR_INVALID` is thrown.

```ts
const order = defineModel({
  id: 'order@1',
  schema: z.object({ id: z.string(), customer: z.string().min(1), status: z.enum(['open', 'closed']) }),
  key: ['id'],
  display: { status: { format: 'enum', enumLabels: { open: 'Open', closed: 'Closed' } } }
})
```

A part declares with `behavior.resource = { prop, slots }` which prop receives a resource snapshot (`IResourceSnapshot`: `status` from `ResourceStatus`, plus `data`, `error`, `refreshing`, `page`) and which slots show while loading, empty or failed. The blueprint writes `{ $resource: 'orders@1', params: { status: { $state: 'page.status' } } }` on that prop. A form control declares the field protocol with `behavior.field = { value, change, read }`: the value prop, the change event and how the event carries the value (`FieldRead`); the renderer uses it to write input back to the bound state.

Rules `resource.bind-target`, `resource.bind-prop` and `resource.params` check a resource binding's id, position and literal parameters; `field.value-bound` warns when a field value is not bound to state. State paths and derives bound inside `params` are checked by `flow.bind-path`, `flow.scope` and `catalog.id-exists` as well. `checkModels(catalog)` checks that model relations point at existing models; `partom doctor` calls it once per run.

## Turn a convention into a rule

A rule is a pure function. With `scope: 'part'` it runs once per node matching `targets`; with `scope: 'blueprint'` once per blueprint. `context.provided(node, 'props.label')` is true only in the `authored` phase and only when an enhancer declares that field in `writes`, so a rule first checks whether the blueprint itself sets the value. `messageKey` in `report` is a stable key that a user interface translates.

```ts
import { defineRule } from '@migaia/part-contract'

export const buttonNeedsLabel = defineRule({
  id: 'orders.button-label',
  targets: ['button'],
  scope: 'part',
  phase: ['authored', 'resolved'],
  severity: 'error',
  check(context) {
    const node = context.node!
    if (node.facets?.props?.label === undefined && !context.provided(node, 'props.label'))
      context.report({
        address: context.address!,
        facet: 'props',
        path: 'label',
        messageKey: 'orders.button-label'
      })
  }
})
```

Pass it to the host with `definePartPlugin({ rules: [buttonNeedsLabel] })`; host loading, `partom doctor` and editors then all run it.

## Find a node from an address

Issues, events and styles all locate nodes by address. A node with an `id` uses it as its segment, otherwise the tag name; siblings with the same name get `#n`; slot members get a `slot.<name>` segment. A list-row instance appends `@item:<key>` to the template node's address, with `% / # @ .` in the key percent-encoded.

```ts
import { createAddressIndex, parseAddress, resolveAddress } from '@migaia/part-contract'

const index = createAddressIndex(blueprint)
const hit = resolveAddress(index, 'orders/rows/item@item:a%2Fb')
// hit.node is the template node, hit.itemKey === 'a/b'
parseAddress('orders/rows/item@item:a%2Fb') // { segments: ['orders', 'rows', 'item'], itemKey: 'a/b' }
```

A template host declares a list like this:

```json
{
  "tag": "list@1",
  "id": "rows",
  "template": {
    "itemKey": "id",
    "items": { "$state": "page.rows" },
    "node": { "tag": "item@1", "id": "item", "facets": { "props": { "label": { "$item": "name" } } } }
  }
}
```

## Define arguments with a schema library

Arguments of enhancers, derives and resources can use any Standard Schema v1 library. `toCatalogSchema` stores the library's JSON Schema in the catalog; for a library without JSON Schema support pass a hand-written JSON Schema too, or it throws `SCHEMA_NOT_SERIALIZABLE`. `assertNoTransform` rejects schemas that rewrite values (for example `z.string().transform(...)`) with `SCHEMA_TRANSFORMS`, because arguments from a remote caller must pass validation unchanged.

```ts
import { assertNoTransform, toCatalogSchema, validateArgs } from '@migaia/part-contract'
import { z } from 'zod'

const args = z.object({ pageSize: z.number().int().min(1) })
assertNoTransform(args)
const jsonSchema = toCatalogSchema(args)
await validateArgs(args, { pageSize: 20 }) // rejects with ARGS_INVALID, issue list on cause
```

## Release, delivery and merge

The stage-4 release path (catalog service, `partom build`/`pull`, the client delivery plugin, the editor) shares these shapes and pure functions instead of each writing its own.

- **Snapshots and version identity.** `IPartSnapshot` holds the `lock`, the blueprints and the descriptors of every referenced definition. `collectDefinitions(blueprints, catalog)` returns every definition id the blueprints reference (node tags, fragments, event handlers and modifiers, `$derive`, `$resource`, model relations, enhancers targeting those parts), each once. A version is identified by `hashBytes` of the raw `snapshot.json` bytes, so every party gets the same value for the same bytes. `parseSnapshot(bytes)` checks the shape and throws `SNAPSHOT_INVALID`, with `cause.pointer` naming the first problem.
- **Remote module names.** `IRemoteModuleRef.name` is the source path relative to the remote-module root and stays stable across versions. `isModuleName` refuses `..`, `.`, absolute paths and names that are not `.ts`/`.tsx`; the catalog and the CLI check it before writing files.
- **Delivery check.** `checkDelivery(snapshot, manifest)` lists every definition id that neither the client build nor a remote module provides.
- **Merge and audit.** `mergeBlueprint(base, ours, theirs)` merges three ways by address and configuration group. Different values on both sides, deleting a node the other side changed, and different child orders are conflicts that keep `ours`. `auditTargets(before, after)` returns the changed addresses and groups.
- **JSON Patch.** `applyPatch` supports `add`, `remove`, `replace` and `move` and rejects any other op as a whole (`PATCH_OP_UNSUPPORTED`) without writing anything.
- **No secrets in blueprints.** The built-in rule `security.secret` reports private-key headers, cloud-key shapes and literal `password`/`secret`/`token`/`apiKey` values as errors; the issue never echoes the value.
- **Budget and virtual-scroll fields.** Descriptors may declare `budget: { size, render }` (bytes, milliseconds) and templates `virtual: { itemHeight, overscan }`; `partom` and the React renderer check them.

## Editor hints

`editor` on a descriptor accepts only thirteen keys: `variants`, `order`, `defaults`, `result`, `commands`, `category`, `subcategory`, `icon`, `keywords`, `examples`, `controls`, `drop`, `preview`. Any other key, or a value of the wrong shape, makes `validateDescriptor` throw `DESCRIPTOR_INVALID` naming the key; put plugin-specific editor data in namespaced `meta` keys.

```ts
import { materialCategoryOf, validateDescriptor } from '@migaia/part-contract'

const button = validateDescriptor({
  kind: 'part',
  id: 'button@1',
  args: { type: 'object', properties: { label: { type: 'string' } } },
  editor: {
    category: 'component',
    keywords: ['button'],
    controls: { label: { control: 'text' } },
    examples: [{ title: 'Confirm', node: { tag: 'button@1', facets: { props: { label: 'OK' } } } }]
  }
})
materialCategoryOf(button) // 'component'
```

`MaterialCategory`, `DropTarget`, `CATEGORY_DROP_TARGETS`, `BuiltinKind`, `FacetName` and `NodeLayer` are the single value tables for palette groups and drop targets; editors do not copy them.

## Commands

Command definitions live in the subentry `@migaia/part-contract/commands`, which runtime clients never load. Each command has one JSON Schema: `Commands[name].input` validates input and `toCatalogSchema` turns it into the catalog schema.

```ts
import { commandCatalog, commandTool, Commands } from '@migaia/part-contract/commands'

const result = Commands['draft.checkpoint'].input['~standard'].validate(input)
const catalog = commandCatalog() // exits, requirements and schemas of every command
const tool = commandTool(Commands['draft.save']) // MCP tool description named draft_save
```

`commandDescriptors(commandCatalog(), { transport })` from the main entry turns read commands into resource descriptors and write commands into effect descriptors, so blueprints can reference `cmd.<name>@1`.

## Version data

A version reference is one string in six forms (`checkpoint:`, `snapshot:`, `env:`, `release:`, `label:`, `revision:`); `parseVersionRef` parses it and `formatVersionRef` writes it back. `validateVersionNote` returns every problem of a version note at once; `normalizeVersionNote` trims the title and removes duplicate tags before storing. Duplicate tags are not an error.

## Located references

`collectDefinitions(blueprints, catalog, { located: true })` and `collectStores(blueprints, { located: true })` return the blueprint, node address and JSON Pointer of every reference, for example `/facets/events/click/handler`. Without the third argument the result is unchanged: the deduplicated id list.

## Rule predicates

`@migaia/part-contract/doctor` exports the predicates the rules use (`slotAccepts`, `canAddModifier`, `modifierAppliesTo`, `isBindableDerive` and others) and `DOM_EVENTS`. Editors use them to list only legal options, with the same answers as the rule checks.

## Hooks, subscription concurrency and part state

This package defines how node metadata writes hooks and state; hosts and renderers run it as written:

- `hooks: [{ as, use, args? }]`: the node's hook layer, called in order; `{ $hook: '<as>', path? }` reads a result (source group `signals`); the subscription key `hook:<as>.<event>` subscribes to a hook event; the platform effect `part.hook.call@1 { node?, as, action, args? }` calls an action. `hookUses` and `hookEventName`/`parseHookEvent` read these forms.
- Subscription fields `concurrency` (`parallel`, `queue`, `restart`, `exhaust`) and `transition` (the name of a `react.transition@1` hook on the node or an ancestor).
- The node field `state: { reducer?, initial? }`, the descriptor kind `reducer` (`defineReducer`) and the platform effect `part.dispatch@1 { node?, type, payload? }`; `PART_STATE_ASSIGN` is the built-in path assignment action.
- A hook arg schema with `format: 'element'` takes one node (`HOOK_ELEMENT_SCHEMA`) or a list (`HOOK_ELEMENTS_SCHEMA`); values are this blueprint's node addresses or `$document`, `$window`. A field with `format: 'handle'` takes a handle name.
- `ReactHook` lists the fourteen built-in `react.*@1` ids. Plans for generated code: `planHookCalls(node, catalog)` (one call per hook, React forms for `react.*` items), `planTransitions(node)` (which subscriptions go into which `startTransition`) and `planPartState(node)` (whether a node's state becomes `useReducer` or `useState`). Each gives the same output for the same input.
- The `/doctor` hook and state rules are named `hook.*`, `subscription.*` and `state.*`, for example `hook.unknown`, `hook.event-unknown`, `hook.target-node`, `subscription.concurrency-missing`, `subscription.transition-hook` and `state.reducer-unknown`.

## App shell: errors, boundaries, navigation and windows

This package registers the app shell's names, limits and shapes; hosts and plugins implement them (`app-shell.ts`, runtime-neutral):

- Errors: `ErrorOrigin` (`native`, `render`, `boundary`, `effect`, `resource`, `host`) is the origin a report point gives; the `$event` of the platform event `PART_ERROR_EVENT` (`part:error`) is `{ source, address?, error }`, where `error` is the `summarizeError` summary (no `stack`); at most `ERROR_EVENT_RATE` (20) dispatches per host per second.
- Boundaries: the node's `boundary` layer `{ fallback?: { fragment, props? }, resetOn? }`; fragment expansion places the fallback under the reserved slot `BOUNDARY_FALLBACK_SLOT`, and inside that subtree `$error` reads the error the boundary caught. Rules `boundary.fallback-fragment`, `boundary.prop-reserved`, `boundary.reset-ref`.
- Navigation and windows: the `router.navigate@1` args in `PLATFORM_EFFECT_ARGS` (`to`/`href`, `mode`, `query`, `hash`, `state`, `target`, `window`) and the schemas of the three window effects; `serializeWindowFeatures` builds the `window.open` feature string. Rules `navigate.window-first`, `navigate.window-queue`, `navigate.href-target`, `navigate.target-mode`, `navigate.reload-args`.
- Engines: `ROUTER_ENGINE_PLUGIN` (`part:router-engine`), `BUILTIN_ROUTER_ENGINE` (`part`).
- Prop-schema annotation `PROP_REFS_KEYWORD` (`x-part-refs: true`): on a prop or field it tells renderers to pass the value references inside through unevaluated; the part's own runtime evaluates them in its own scope (for example the router outlet evaluates `loader.params` against the navigation target). `propRefsPlan(schema)` compiles a schema into a plan of the marked places (cached per schema object), and `propRefsChild(plan, field)` takes a field's sub-plan.
- The editing layers `NodeLayer` include `boundary`; editors build one form for it.

## Slice updates and step scheduling

The operation shapes of `state.patch@1`, a step's `schedule` and its eject plan live in the contract, shared by hosts and editors:

- Constants: `PlatformEffect.statePatch`, `PatchOp` (five operations), `PatchFailureReason` (the `detail.reason` of `STATE_PATCH_INVALID`), `ScheduleMode`, `TaskPriority`, `STORE_ACTION_EFFECT_PREFIX` and `storeActionEffectId(namespace, action)` (the effect id `store.<namespace>.<action>@1` of an external store action), and the reserved argument name `PATCH_PREVIOUS_ARG`.
- The chain step type `IChainStep` and the subscription `IEventSubscription` have an optional `schedule`; `resolveStepSchedule` gives the moment a host waits for (`sync` and no value are `undefined`), `normalizeSchedule` writes the parts an editor splits back into the authored form.
- Rules: `state.patch-op-shape` (an operation's fields do not fit its kind), `state.patch-namespace` (one patch spans two namespaces), `state.patch-update-sync` (`update` names an async derive), `state.patch-index-after-structural` (an index after the array had items inserted, removed or moved), `state.store-action-unknown` (a `store.` handler the catalog does not have), `schedule.literal`, `schedule.options`, `schedule.sync-effect`. The existing rules `state.source-write`, `hook.state-write` and `subscription.transition-context-write` check literal patch paths too; `navigate.window-first` and `navigate.window-queue` treat a deferring `schedule` like `debounce@1` and `concurrency: 'queue'`.
- Eject plan: `planStepSchedule(schedule)` returns the wait statement placed before a step (`task` moves the step body into the `scheduler.postTask` callback) and the native APIs it uses (`requires`); the same input gives the same text. `planScheduleFallback(requires)` produces a local fallback module (`schedule-fallback.ts`) for the `scheduler.postTask`, `scheduler.yield` and `requestIdleCallback` Safari lacks, installed only when the global is missing (`MessageChannel` and `setTimeout(0)`), or `undefined` when none is needed.

## Error codes

Source `part.contract`: `BLUEPRINT_INVALID`, `ADDRESS_INVALID`, `ADDRESS_DUPLICATE`, `DESCRIPTOR_INVALID`, `SCHEMA_NOT_SERIALIZABLE`, `SCHEMA_TRANSFORMS`, `ARGS_INVALID`, `RULE_FAILED`, `FRAGMENT_CYCLE`, `FRAGMENT_TOO_DEEP`, `FRAGMENT_TOO_LARGE`, `PATCH_OP_UNSUPPORTED`, `SNAPSHOT_INVALID`.

## Build and verify

```bash
pnpm --filter @migaia/part-contract run fmt
pnpm --filter @migaia/part-contract run lint
pnpm --filter @migaia/part-contract run typecheck
pnpm --filter @migaia/part-contract run test
```


## Internationalization (`$t` & Message Checks)

Reference localized messages in blueprint and fragment props with `{ $t: 'ns:key', args: { ... } }`. Validate individual patterns with `parseMessage`, verify cross-locale catalogs with `checkMessages`, and read localized descriptor metadata with `descriptorText(descriptor, field, translate)`.
