# @migaia/part-plugin-dom

part 宿主的 DOM 插件：页面级焦点管理、层级管理、样式表写入、事件适配和 aria 落地。与 UI 框架无关，由渲染插件在提交期调用。

## 用法

`domPlugin(options)` 是插件工厂，每个宿主装一次，装在渲染插件（例如 `@migaia/part-plugin-react` 的 `reactPlugin()`）之前。入口只写三步：

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from './partom.config.ts'

const host = await createPartHost({
  plugins: [domPlugin({ layout: { persistSizes: false } }), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

选项（层级 z-index、焦点、样式表挂载点、布局宽度保存、观察事件的默认值、动效引擎）只改变运行时行为，不改变插件往目录里提交的内容，所以 CLI 用默认选项检查蓝图的结论与任何选项下的运行时一致。每个选项及默认值见 [使用手册的“选项一览”](./USEGUIDE.md#选项一览)。

渲染插件通过 `domPlugin.getFeature('focus' | 'layer' | 'stylesheet' | 'events' | 'aria' | 'layout' | 'motion')` 取得这些能力。

## 行为

- **焦点**：打开声明了 `focus.restore` 的 part 时记录焦点，关闭时恢复；原元素已被移除时，退到最近的仍存在的可聚焦元素，不会落到 `body`。模态 part 打开期间，页面其余顶层元素设为 `inert`。打开时先调 `focus.open` 再调 `layer.open`，关闭时先 `layer.close` 再 `focus.close`。
- **层级**：模态对话框用 `showModal()`；顶层元素之上的弹层用 popover 进入顶层；其余按语义层级取 z-index，写在专用的 `stacking` 层，不写 `style` 属性。Esc 只关闭最上层，并通过 `onDismiss` 通知调用方。声明了 `dismiss.outside` 的 part 在它外部按下指针时也只关闭最上层；这次点击不会被拦截，照常到达目标。`close` 是幂等的。
- **样式**：每个宿主一张样式表，按（层，地址）保存规则，原地更新。
- **事件**：`dom` 与 `custom` 事件用 `addEventListener` 注册，修饰符同步执行；`custom` 事件名必须以插件名加冒号开头。`outside` 修饰符把监听挂到文档的捕获阶段，只在事件发生于 part 元素之外时触发，所以外层 `stopPropagation` 挡不住它；它只用于 `dom` 事件。捕获阶段监听用订阅的 `capture: true`。`delegate` 为模板节点的每个事件在模板宿主上只挂一个监听，按事件目标找到所在的行实例，以 `…@item:<键>` 地址派发。
- **aria**：关联属性中的地址解析为目标元素的 id，并写入 `data-part-address`。`applyStates` 把由状态派生的值写成 `aria-<名称>`，`undefined`/`null` 移除该属性。
- **布局**：`layout.attach` 给布局 part 加上区域地标属性、可拖动并记住宽度的分隔条、窄屏折叠成抽屉，以及 F6 区域切换；尺寸写在专用的 `layout` 层。
- **模板行样式**：一条地址规则同时匹配该地址的全部行实例。
- **观察事件**：内置 `visible`、`hidden`、`resize`、`reach-end` 四个事件源，蓝图像订阅 `click` 一样订阅它们；相同参数的订阅共用一个 `IntersectionObserver`，所有 `resize` 订阅共用一个 `ResizeObserver`。其他插件可以用 `events.registerSource` 加新的事件源，用 `events.observe` 在自己的代码里订阅。
- **动效**：节点的 `motion` 配置组声明进入、离开、悬停、按下、进入视口和状态变化时播放的动画，默认用浏览器的 Web Animations 引擎；内置 6 个预设，GSAP 引擎在子入口 `@migaia/part-plugin-dom/motion-gsap`。系统要求减少动态效果时直接跳到结束状态。

由组件自己管理焦点与层级的 part（`managedBy: 'component'`，例如 Radix）不经过焦点与层级管理。

页面集成（对话框容器、本地存储、文档标题与焦点、离开提示与 `page-leave`）与输入事件详情，见 [使用手册](./USEGUIDE.md#页面集成)。

## 请求层

宿主自己不发 HTTP 请求，也不读浏览器状态；本包补上请求层在页面里需要的两样东西：

- **默认传输 `httpFetchPlugin()`**：一个单独的插件（不在 `domPlugin` 里），用 `fetch` 发出宿主组装好的请求（接口表 `http-api` 生成的读与写都经它）。响应头的键转为小写，body 以文本交回宿主，由宿主按 `content-type` 解码。一个宿主只有一个传输：要换成 axios、ky 或自己的实现，用 `@migaia/part-host` 的 `defineHttpTransport(transport)` 代替它。没装传输时请求以 `HTTP_TRANSPORT_MISSING` 失败，装上之后同一宿主的请求即可发出，安装先后不影响结果。
- **环境服务 `part.environment`**：`domPlugin` 在页面上提供 `{ focused, online, visible, subscribe }`（`document.hasFocus()`、`navigator.onLine`、`document.visibilityState`，变化时通知）。资源引擎的 `refetchOnFocus`、`refetchOnReconnect`、`pollInBackground` 靠它生效；没有这个服务的宿主里这些选项不起作用，内置引擎报告一次诊断 `ENVIRONMENT_MISSING`（`part.host`）。

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin, httpFetchPlugin } from '@migaia/part-plugin-dom'

const host = await createPartHost({ plugins: [domPlugin(), httpFetchPlugin(), reactPlugin(), project.plugin()] })
```

接口表、拦截器与引擎选项的写法见 [part-host 使用手册的“请求层”](../part-host/USEGUIDE.md)。

## 全局错误与窗口

- `captureNativeErrors: true` 把浏览器的 `error`、`unhandledrejection` 以来源 `native` 交给宿主错误出口（缺省关闭，见 [全局错误捕获](./USEGUIDE.md#全局错误捕获)）。
- `part.window.open@1`、`part.window.navigate@1`、`part.window.close@1` 在点击的同步阶段打开窗口，再把异步取得的地址设进同一窗口（见 [窗口效果](./USEGUIDE.md#窗口效果)）。

## 效果调度

`browserScheduler()`：浏览器的调度实现，`domPlugin()` 缺省随插件安装（选项 `scheduler`）。步骤的 `schedule` 用 `scheduler.postTask`、`scheduler.yield`、`requestAnimationFrame`、`requestIdleCallback`；Safari 上没有的 API 退回到 `MessageChannel` 与 `setTimeout`，并报告一次 `SCHEDULE_FALLBACK`。详见 [使用手册](./USEGUIDE.md#效果调度)。

## 错误码（source `part.dom`）

`NATIVE_ERROR`、`WINDOW_BLOCKED`、`WINDOW_UNKNOWN`、`WINDOW_CLOSED`、`WINDOW_TARGET_INVALID`、`CUSTOM_EVENT_UNNAMESPACED`、`STYLESHEET_UNSUPPORTED`、`MODIFIER_UNAVAILABLE`、`MODIFIER_FAILED`、`MODIFIER_PLACEMENT_DELEGATED`、`EVENT_SOURCE_DUPLICATE`、`EVENT_SOURCE_UNDECLARED`、`EVENT_SOURCE_FAILED`、`MOTION_ENGINE_FAILED`、`MOTION_ENGINE_UNKNOWN`、`MOTION_PRESET_MISSING`、`MOTION_ENGINE_DUPLICATE`。含义见 [使用手册](./USEGUIDE.md#错误码)。


## 语言同步与浏览器语言检测

- 页面集成自动同步 `document.documentElement.lang` 到宿主当前有效语言（`host.i18n.locale()`），宿主卸载时恢复原值。
- 向宿主提供 `part.locale-languages` 服务以支持 `defineLocales({ detect: true })` 读取 `navigator.languages`。
