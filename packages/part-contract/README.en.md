# @migaia/part-contract

Data and validation contract of the part platform: blueprint format, part addresses, descriptors, behavior groups, Standard Schema intake and the rule engine. It does not depend on the DOM, Node, Bun or React, so the editor, servers, the CLI and hosts all run the same rules.

## Start here

```ts
import { createRuleEngine, parseBlueprint } from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

const engine = createRuleEngine({ rules: builtinRules, catalog })
const issues = engine.run('authored', parseBlueprint(input))
```

`catalog` is a read-only view: `get(id)` returns a descriptor, `majors(name)` the available majors of a name, and `writesFor(tag)` the fields enhancers declare they write.

## Addresses

- A node with an `id` uses it as its segment; otherwise the tag name (without `@major`, other characters replaced by `-`).
- Repeated same-name siblings get ordinals: `orders/button#0`, `orders/button#1`.
- Slot members add a `slot.<name>` segment: `orders/filter/slot.empty/text`.
- Template row instances append the row key: `orders/rows/status@item:123`. A template host declares the repeated subtree as `template: { itemKey, items, node }`; `rows` is a `{ $state }` binding or a literal array, and `{ $item: 'field' }` inside `node` reads the current row.

## Rules

`/doctor` exports 37 built-in rules in twelve groups: html, aria, slot, catalog, style, event, flow, behavior, layout, resource, field and security. Rules run in two phases, `authored` (the raw blueprint) and `resolved` (after enhancement); rendered checks belong to `partom doctor --rendered`. In the authored phase, fields an enhancer declares in `writes` count as provided.

A throwing rule does not stop the others; it produces a `RULE_FAILED` issue whose `cause` is the original error.

## Hooks and part state

This package defines how node metadata writes hooks and state; hosts and renderers run it as written:

- `hooks: [{ as, use, args? }]`: the node's hook layer, called in order; `{ $hook: '<as>', path? }` reads a result (source group `signals`); the subscription key `hook:<as>.<event>` subscribes to a hook event; the platform effect `part.hook.call@1 { node?, as, action, args? }` calls an action. `hookUses` and `hookEventName`/`parseHookEvent` read these forms.
- Subscription fields `concurrency` (`parallel`, `queue`, `restart`, `exhaust`) and `transition` (the name of a `react.transition@1` hook on the node or an ancestor).
- The node field `state: { reducer?, initial? }`, the descriptor kind `reducer` (`defineReducer`) and the platform effect `part.dispatch@1 { node?, type, payload? }`; `PART_STATE_ASSIGN` is the built-in path assignment action.
- A hook arg schema with `format: 'element'` takes one node (`HOOK_ELEMENT_SCHEMA`) or a list (`HOOK_ELEMENTS_SCHEMA`); values are this blueprint's node addresses or `$document`, `$window`. A field with `format: 'handle'` takes a handle name.
- `ReactHook` lists the fourteen built-in `react.*@1` ids. Plans for generated code: `planHookCalls(node, catalog)` (one call per hook, React forms for `react.*` items), `planTransitions(node)` (which subscriptions go into which `startTransition`) and `planPartState(node)` (whether a node's state becomes `useReducer` or `useState`). Each gives the same output for the same input.
- The `/doctor` hook and state rules are named `hook.*`, `subscription.*` and `state.*`, for example `hook.unknown`, `hook.event-unknown`, `hook.target-node`, `subscription.concurrency-missing`, `subscription.transition-hook` and `state.reducer-unknown`.

## Argument schemas

`toCatalogSchema` accepts any Standard Schema v1 library (zod, valibot, arktype) and stores its JSON Schema in the catalog. `assertNoTransform` rejects schemas that transform values, because remote arguments must validate unchanged.

## Editor hints, commands and version data

- Editor hints: `editor` on a descriptor accepts thirteen typed keys; `materialCategoryOf` gives the material category.
- Commands: the subentry `@migaia/part-contract/commands` carries the input and output schemas of every command, the catalog and the MCP tool mapping.
- Version data: `parseVersionRef`, `validateVersionNote`, `normalizeVersionNote`.
- Located references: the `{ located: true }` mode of `collectDefinitions` / `collectStores`.
- Rule predicates: `slotAccepts`, `canAddModifier` and others from `@migaia/part-contract/doctor`.

See the [guide](./USEGUIDE.en.md).

## App shell

Error origins and `part:error`, the node `boundary` layer, navigation argument and window effect schemas, the router engine plugin name, and the prop-schema annotation `x-part-refs` that keeps renderers from evaluating value references. See the [guide](./USEGUIDE.en.md#app-shell-errors-boundaries-navigation-and-windows).

## Slice updates and step scheduling

The operation shapes of `state.patch@1` (`PatchOp`, `PatchFailureReason`), a step's `schedule` (`ScheduleMode`, `TaskPriority`, `resolveStepSchedule`), external store action effect ids (`storeActionEffectId`), eight rules and the eject plans `planStepSchedule`, `planScheduleFallback`. See the [guide](./USEGUIDE.en.md#slice-updates-and-step-scheduling).

## Error codes (source `part.contract`)

`BLUEPRINT_INVALID`, `ADDRESS_INVALID`, `ADDRESS_DUPLICATE`, `DESCRIPTOR_INVALID`, `SCHEMA_NOT_SERIALIZABLE`, `SCHEMA_TRANSFORMS`, `ARGS_INVALID`, `RULE_FAILED`, `FRAGMENT_CYCLE`, `FRAGMENT_TOO_DEEP`, `FRAGMENT_TOO_LARGE`, `PATCH_OP_UNSUPPORTED`, `SNAPSHOT_INVALID`.


## Internationalization (i18n) Contract

- Value reference `$t` (`{ $t: '<namespace>:<key>', args? }`), classified under `context` state source and tracked by `valueRefKey`, `collectArgRefs`, and platform references (`ReferenceKind.message`).
- Message parsing and static checks: `parseMessage` (linear-time string interpolation, `$plural`, `$select`), `checkMessages`, and built-in doctor rule `message.unknown`.
- Localized descriptor metadata: `MESSAGE_META_KEY` (`meta['part.i18n']`) and `descriptorText(descriptor, field, translate?)`.
- Error cause summaries (`summarizeCauses`, bounded by `ERROR_CHAIN_LIMIT = 8`), `PlatformEffect.localeSet` (`part.locale.set@1`), and `PlatformDerive.i18nError` (`part.i18n.error@1`).
