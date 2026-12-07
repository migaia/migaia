# @migaia/part-layouts

Page layouts for the part platform: `defineLayout` and four built-in layouts. A layout is a part with `behavior.layout`, and its regions are slots. This package only declares data and does not depend on the DOM or React. Browser behaviour (region landmarks, draggable separators, collapsing into a drawer on narrow screens, F6 moving focus between regions) is carried out by `@migaia/part-plugin-dom`; `@migaia/part-plugin-react` renders it.

## Start here

```ts
import { createPartHost, defineProject } from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'

// Layouts contribute parts to the catalog, so they are a project member next to the project's own plugins.
const project = defineProject({ name: 'orders', plugins: [layoutsPlugin(), appPlugin] })

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), project.plugin()] })
await host.ready()
await host.blueprint.load({
  id: 'orders',
  version: 1,
  root: {
    tag: 'nav-content@1',
    facets: {
      props: { labels: { nav: 'Navigation' } },
      slots: { nav: [{ tag: 'menu@1' }], content: [{ tag: 'orders-table@1' }] }
    }
  }
})
host.mount(document.getElementById('root'), 'orders')
```

`layoutsPlugin()` is a plugin factory without options: calling it only records a request, and the host builds the plugin at install. The four built-in layouts do not depend on options, so the catalog is the same wherever you list it.

## Built-in layouts

| id | Regions |
|---|---|
| `single@1` | `content` (main) |
| `nav-content@1` | `nav` (navigation, resizable 160–480, default 240, collapses below 720), `content` |
| `nav-tree-content@1` | `nav` (navigation, fixed 64, collapses below 960), `tree` (navigation, resizable 200–520, default 280, collapses below 720), `content` |
| `header-content-footer@1` | `header` (banner), `content`, `footer` (contentinfo) |

Region labels default to English (`Main navigation`, `Contents`); a blueprint localises them with `props.labels`.

## Custom layout regions

A layout tree from the layout designer uses `layout:grid` as its grid, and each region is one of these five parts:

- `layout:card-region`: a card surface; `layout:native-region`: a plain `<section>`. Neither has a script.
- `layout:scale-region`: the end user resizes it along `axis` by drag or arrow keys, neighbours give way through the grid tracks, and the size is remembered per `storageKey` in the browser.
- `layout:drag-region`: its move handle at the top left can be dragged onto another movable region of the same grid, and the two trade cells; with the handle focused, arrow keys trade with the previous or next movable region in reading order. Only the generated cell classes change hands, never an inline position; the cells each region holds are remembered per grid in the browser, and a `move` event (`{ regionId, cell }`) reports each trade.
- `layout:drag-scale-region`: moves the same way and has the separator of a scale region; it resizes only itself, never the grid tracks, because it can leave its cells.

The generator passes `storageKey` (`layout:<layout id>/<node id>`); positions and sizes the user sets are never written back to metadata. On narrow one-column screens regions stack in reading order, and moves do not change that order.

See [USEGUIDE.en.md](./USEGUIDE.en.md) for more.
