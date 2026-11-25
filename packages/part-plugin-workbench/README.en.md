# @migaia/part-plugin-workbench

The interface plugin shared by the editor (5174) and the workshop (5176). The whole interface is part metadata: two domain parts, composition fragments, single-step effects and the one command transport. Applications only assemble plugins and write blueprints.

## Install

```ts
import { workbenchCommands, workbenchPlugin } from '@migaia/part-plugin-workbench'

// project members: layoutsPlugin(), routerPlugin(), shadcnPlugin(), workbenchPlugin(), workbenchCommands, …
```

- `workbenchPlugin({ api, deadlines, loginRoute })`: `api` is the application's own same-origin forwarding prefix (default `/api`); install fails when it is not a same-origin path. Set `loginRoute` on 5176 only.
- `workbenchCommands`: resources and effects generated from the command table. Reads are resources `cmd.<name>@1`, writes are effects `cmd.<name>@1`, and all go through Feature `workbench.transport`. Its `commands` Feature is studio's `part.commands`.

## Contents

- Parts: `wb-shell@1` (editor shell layout with a collapsible inspector) and `wb-dependency-graph@1` (material dependency graph; `graph` binds `cmd.material.graph@1` directly and a node click emits `select`).
- Fragments: `wbf-editor-bar@1`, `wbf-session-ended@1`, `wbf-note-form@1`, `wbf-context-display@1` and more, composed of shadcn, studio and router parts; the editor can copy and take them apart.
- State: memory namespace `wb` (`wb.session.*`, `wb.modules.*`) and the per-user persisted namespace `wbPrefs` (`wbPrefs.lastTenant`).
- Event source `wb.session@1` with event name `wb:session`; a subscription picks its outcome with `options.outcome`: `ended`, `login-required`, `reauth-required`.
- Node hook `wb.enter@1` (type `lifecycle`): emits one `enter` event after the node mounts; a blueprint writes `hooks: [{ as: 'enter', use: 'wb.enter@1' }]` and subscribes to `hook:enter.enter`. Submit-like buttons and fragments subscribe with `concurrency: 'exhaust'` and bind the button's `disabled` to `part.subscription.pending@1`, so repeated clicks while a run is going are dropped.
- New windows (page management, canvas) open through the platform effects `part.window.open@1` → `cmd.editor.launch@1` → `part.window.navigate@1`; see the [guide](./USEGUIDE.en.md#opening-the-editor-in-a-new-window).
- Error codes in `src/error-code.ts`: `WORKBENCH_COMMAND_FAILED`, `WORKBENCH_COMMAND_REJECTED`, `WORKBENCH_COMMAND_ABORTED`, `WORKBENCH_COMMAND_TIMEOUT`.

Browser code holds no catalog credential: requests go to the same-origin prefix only, authenticated by the application server's `HttpOnly` cookie.


## Internationalization (`wb` Message Catalog)

- `workbenchPlugin` registers `workbenchMessages` (`wb` namespace, `en` default and `zh-CN` inline catalogs, plus host-level error mappings) without declaring `locales` (the hosting app selects the active locale).
- All fragment and part UI copy uses `$t`, `useMessage`, and `meta['part.i18n']`; form failure alerts resolve via `part.i18n.error@1` with call-site `keys` for position-dependent codes and `Retry-After` `messageArgs` on HTTP 429 refusals.
