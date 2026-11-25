# @migaia/part-plugin-shadcn

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

shadcn/ui 的全部 66 个组件，拆成 312 个细粒度部件，供 part 宿主在蓝图里组合。每个官方子组件（如 `Dialog` 的 Trigger、Content、Header、Title）都是一个独立部件，变体、尺寸和状态都是 props；Chart、Combobox、Data Table、Date Picker、Command Dialog 和默认确认对话框是片段，可在线复制后拆开修改。没有“大块部件”：组合只用片段。

- 实现沿用 shadcn 的 Radix 版写法；焦点、键盘与 aria 由 Radix 负责。
- 不用 Tailwind：样式是一份只读主题令牌的样式表，亮色缺省，`prefers-color-scheme: dark` 或根元素 `data-theme="dark"` 切到暗色。
- 依赖较重的组件（Calendar、Carousel、Command、Code Block、Drawer、Input OTP、Resizable、Toast）在各自子入口里，页面第一次渲染这些部件时才加载。

## 从这里开始

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { shadcnPlugin } from '@migaia/part-plugin-shadcn'

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), shadcnPlugin()] })
```

蓝图里直接写部件节点，受控状态绑定到页面状态，事件订阅到效果：

```json5
{ tag: 'dialog-root@1', facets: { props: { open: { $state: 'page.inviteOpen' } },
    events: { 'open-change': { handler: 'part.set-state@1', args: { path: 'page.inviteOpen', value: { $event: 'open' } } } } },
  children: [
    { tag: 'dialog-trigger@1', facets: { props: { text: '邀请成员', variant: 'outline' } } },
    { tag: 'dialog-content@1', children: [
      { tag: 'dialog-header@1', children: [{ tag: 'dialog-title@1', facets: { props: { text: '邀请成员' } } }] },
      { tag: 'dialog-footer@1', children: [{ tag: 'button@1', facets: { props: { text: '发送' } } }] } ] } ] }
```

## 选项

| 选项 | 缺省 | 作用 |
|---|---|---|
| `styles` | `'inject'` | 把样式表放进宿主文档一次（`<style data-part-ui-styles>`）；`'none'` 时由应用放置导出的 `shadcnStyles` |
| `components` | 全部 | 只登记列出的组件；片段用到的部件随片段一起登记 |
| `subpaths` | 全部 | 只装入列出的子入口；`[]` 表示一个也不装 |

覆盖层内容部件（`alert-dialog-content`、`dialog-content`、`sheet-content`、`drawer-content`、`popover-content`）与 `confirm-dialog@1` 支持 `dismiss: { escape?: boolean, outside?: boolean }` 配置关闭方式（确认框默认 Esc 与取消按钮关闭、点遮罩不关闭）；`toaster@1` 与 `toast.show@1` 支持 `duration`、`closeButton`、`swipeDirections`、`dismissible` 配置通知关闭交互。组件与部件的完整对照、事件命名、主题令牌、关闭配置和确认对话框协议见 [使用手册](./USEGUIDE.md)。
