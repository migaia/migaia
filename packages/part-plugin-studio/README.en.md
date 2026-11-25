# @migaia/part-plugin-studio

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

In-site editor: edit blueprints directly on the running site. Alt-click any part on the page to select it; the sidebar has a node tree, a property form generated from the part descriptor, an issue list, a catalog overview and an annotated JSON5 metadata view. Edits apply to the current page at once, can be undone and redone, and can be saved as a catalog service draft. As the editor's canvas, the two sides sync only over the rpc service `part.studio`.

The editor itself is built from parts and one blueprint (`studio`), so other plugins can add their own panels to the sidebar.

## Start here

The in-site editor is for development and demo environments only, so it goes into the project definition's `dev`, not `plugins`; its interface is made of `@migaia/part-plugin-shadcn` parts, so install `shadcnPlugin()` in the same host:

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { studioPlugin } from '@migaia/part-plugin-studio'

export default defineProject({
  name: 'site',
  plugins: [sitePlugin],
  dev: [studioPlugin({ catalog: { service: 'https://catalog.example.com', project: 'site' } })],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

A development entry installs the development members with `project.plugin({}, { dev: true })`; a production entry writes `project.plugin()` and its output contains no editor:

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin({}, { dev: true }), remotePlugin(remoteOptions)]
})
await host.ready() // also waits for the editor sidebar to be mounted
host.mount(document.getElementById('app'), 'site')
```

On the page, press `Alt+Shift+E` to show the sidebar and Alt-click a part to select it.

## What it does

- **Selection:** Alt-clicking an element with a part address selects that node; its blueprint becomes the edit target and an outline is drawn on the page.
- **Editing:** the property form comes from the part descriptor (the props JSON Schema and `editor` hints). Each change is a set of JSON Patch operations, and the host recomputes only the affected addresses. A change the rules reject does not apply, and its issues show in the issue list.
- **Hooks and part state:** the `hooks` layer list, a node's `state` (reducer, `initial` and the read-only eject form) and a subscription's `transition` have form fields; the canvas trace answer carries the part state snapshot and the current values of `react.state@1` (run time only, never in a draft).
- **Metadata:** the JSON5 view shows the current blueprint with syntax highlighting, with part titles and effect origins as comments. It is for reading only.
- **Drafts:** "Save draft" submits the unsaved changes to the catalog service as one changeset; on failure the changes stay for a retry.
- **Canvas sync:** with `sync.editorOrigins`, the page becomes the editor's canvas and offers loads, patches, module pushes, drag hit tests, resource trials, highlights and traces over the single rpc service `part.studio`; only listed origins connect and tokens never reach the canvas.
- **`studioEditorPlugin`:** the editor side's drafts, canvas sessions, drags and draft commands, reached only through effects, `studio.*` state, event sources and two primitive parts.
- **`/form` subpath:** form models of the eleven node layers (including `hooks` and the error boundary layer `boundary`) and the node and blueprint sections, edits as JSON Patch and `LinkageOptions` with legal options only; no React, no DOM.
- **`/edit` subpath:** pure structure functions (insert, move, copy, delete, wrap into a fragment, wrap the root) and the local draft `DraftDocument`.
- **`/client` subpath:** the editor-side `StudioCanvasClient` (isolation check, generations, deadlines, modules before blueprints, draft pushes and replay).
- **`/protocol` subpath:** method names, call paths and request and result types of `part.studio`.

## State patch and scheduling forms

The ordered operation list form of `state.patch@1`, every step's `schedule` field, and the `when` condition of `catch` steps. See the [guide](./USEGUIDE.en.md#state-patch-and-step-scheduling-forms).

## Error codes (source `part.studio`)

`STUDIO_PATCH_REJECTED` (the rules rejected a change; the issues are returned and shown, not sent to `onError`), `STUDIO_DRAFT_FAILED` (saving a draft failed; the changes stay), `STUDIO_PANEL_DUPLICATE` (another plugin already registered a panel with that id).


## Internationalization Authoring Support

- Value reference picker adds `RefKind.message`, listing default-locale keys grouped by namespace with current-locale translation previews and writing `{ $t: '<namespace>:<key>' }`.
- Inspector rows display both the message name and translated preview for `$t` values, and resolve localized descriptor and prop labels via `descriptorText`.
