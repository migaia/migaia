# @migaia/part-plugin-studio

Visual editor studio plugin for Tianshu projects: page-tree structure editing, undo/redo history, JSON5 metadata view, layer inspection, event-chain editing, library palette, canvas highlight overlay, and reusable console/studio parts (`command-bar`, `library-browser`, `member-list`, `audit-table`, `release-pipeline`).

## Exports

- `@migaia/part-plugin-studio`: codegen plugin entry for `defineProject({ plugins: [studioPlugin()] })`.
- `@migaia/part-plugin-studio/runtime`: runtime helpers, edit controllers (`StudioEditSession`, `EditHistory`, `CanvasHighlightController`, `StudioHighlightOverlay`, `StudioLayerInspector`, `StudioEventChainEditor`, `StudioLibraryPalette`, `StudioGraphPanel`, `printJson5`), and shared studio/console parts.
