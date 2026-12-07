# @migaia/part-layouts

part 平台的页面布局：`defineLayout` 和四种内置布局。布局是带 `behavior.layout` 的 part，区域就是插槽；本包只声明数据，不依赖 DOM 或 React。区域地标、可拖动的分隔条、窄屏折叠成抽屉、F6 在区域间移动焦点等浏览器行为由 `@migaia/part-plugin-dom` 执行，`@migaia/part-plugin-react` 负责渲染。

## 从这里开始

```ts
import { createPartHost, defineProject } from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'

// 布局往目录里提交部件，所以它是项目成员，和项目自己的插件写在一起。
const project = defineProject({ name: 'orders', plugins: [layoutsPlugin(), appPlugin] })

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), project.plugin()] })
await host.ready()
await host.blueprint.load({
  id: 'orders',
  version: 1,
  root: {
    tag: 'nav-content@1',
    facets: {
      props: { labels: { nav: '主导航' } },
      slots: { nav: [{ tag: 'menu@1' }], content: [{ tag: 'orders-table@1' }] }
    }
  }
})
host.mount(document.getElementById('root'), 'orders')
```

`layoutsPlugin()` 是不带选项的插件工厂：调用它只记下请求，宿主安装时才生成插件。四种内置布局与选项无关，所以写在宿主级还是项目里，目录内容都一样。

## 内置布局

| id | 区域 |
|---|---|
| `single@1` | `content`（main） |
| `nav-content@1` | `nav`（导航，可调 160–480，默认 240，窄于 720 折叠）、`content` |
| `nav-tree-content@1` | `nav`（导航，固定 64，窄于 960 折叠）、`tree`（导航，可调 200–520，默认 280，窄于 720 折叠）、`content` |
| `header-content-footer@1` | `header`（banner）、`content`、`footer`（contentinfo） |

区域标签默认是英文（`Main navigation`、`Contents`），用蓝图的 `props.labels` 本地化。

## 自定义布局区块

布局设计器生成的布局树用 `layout:grid` 做网格，每个区块是下面五种部件之一：

- `layout:card-region`：卡片外观；`layout:native-region`：普通 `<section>`。两者没有脚本。
- `layout:scale-region`：终端用户沿 `axis` 拖动或用方向键调整大小，邻区经网格轨道让位，尺寸按 `storageKey` 记在浏览器里。
- `layout:drag-region`：左上角的移动把手可以拖到同一网格的另一个可移动区块上，两者交换格位；把手获得焦点时方向键与阅读顺序中前一个或后一个可移动区块交换。只交换生成的格位类，不写内联定位；各区块占用的格位按网格记在浏览器里，发出 `move` 事件（`{ regionId, cell }`）。
- `layout:drag-scale-region`：同上可移动，并带可伸缩区块的分隔条；它只改自身尺寸，不改网格轨道，因为它会离开原格位。

`storageKey` 由生成器传入（`layout:<布局 id>/<节点 id>`），用户拖出的位置与尺寸从不写回元数据。窄屏单列时区块按阅读顺序堆叠，移动不改变堆叠顺序。

更多用法见 [USEGUIDE.md](./USEGUIDE.md)。
