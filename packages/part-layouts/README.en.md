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

See [USEGUIDE.en.md](./USEGUIDE.en.md) for more.
