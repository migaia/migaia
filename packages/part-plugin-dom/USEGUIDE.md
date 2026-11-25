# `@migaia/part-plugin-dom` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。应用通常不直接调用本包：渲染插件在提交期调用这些能力。下面的场景说明在蓝图和 part 定义里怎么写，以及写渲染插件时怎么调用。

## 按场景查找

| 你遇到的问题                                   | 写法                                      | 看这一节                                         |
| ---------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| 关闭弹窗后焦点回到触发按钮                     | `focus.restore`                           | [焦点恢复](#焦点恢复)                            |
| 下拉框在模态框里也要显示在最上面               | `behavior.layer`                          | [层级](#层级)                                    |
| 点击下拉框外部时关闭它                         | `dismiss.outside`                         | [点击外部关闭](#点击外部关闭)                    |
| 外部点击、按键过滤、防抖、长按、滑动、拖拽 | 订阅修饰符、`click.once.stop` 写法 | [修饰符与事件键简写](#修饰符与事件键简写) |
| 在捕获阶段先拿到事件                           | 订阅选项 `capture: true`                  | [捕获阶段](#捕获阶段)                            |
| 一千行列表不要一千个监听器                     | `events.delegate`                         | [列表事件委托](#列表事件委托)                    |
| 主题色只改一处                                 | `styleHooks`、`stylesheet`                | [样式](#样式)                                    |
| 侧栏可拖动调宽、窄屏折叠、F6 切换区域 | `layout.attach` | [布局](#布局) |
| 改层级 z-index、焦点恢复策略、不保存布局宽度 | `domPlugin(options)` | [选项一览](#选项一览) |
| 配置满足不了，要加一种新能力 | 选项 → Feature 扩展点 → 新插件 | [增强顺序](#增强顺序) |
| 元素进入视口时记录曝光、滚到底加载更多 | `visible`、`hidden`、`resize`、`reach-end` | [观察事件](#观察事件) |
| 插件代码里跟随元素尺寸 | `events.observe` | [在插件代码里订阅与登记事件源](#在插件代码里订阅与登记事件源) |
| 卡片淡入、列表依次出现、离开时淡出 | `motion` 配置组、预设 | [动效](#动效) |
| 动画改用 GSAP | `@migaia/part-plugin-dom/motion-gsap` | [GSAP 引擎](#gsap-引擎) |
| 需要的浏览器能力目录里没有 | 写本地插件、提交描述 | [接入原生浏览器能力](#接入原生浏览器能力) |
| 接口表的请求用 `fetch` 发出，或换成 axios | `httpFetchPlugin()`、`defineHttpTransport` | [请求层](#请求层) |
| 窗口回到前台、网络恢复时重新读取 | `part.environment`、`refetchOnFocus` | [请求层](#请求层) |

## 安装

`domPlugin(options)` 是插件工厂（插件名 `part-dom`），每个宿主装一次，装在渲染插件之前：

```ts
const host = await createPartHost({
  plugins: [domPlugin({ focus: { restore: 'none' } }), reactPlugin(), project.plugin()]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

调用 `domPlugin(...)` 只记下参数，宿主安装时才合并选项、校验并生成插件。选项可以写在三处，后者覆盖前者：宿主级 `createPartHost({ config: { 'part-dom': {...} } })`、工厂参数 `domPlugin({...})`、运行中的 `host.configure('part-dom', {...})`。普通对象按键合并，数组、函数和 DOM 对象整个替换。合并后的选项不合法时，宿主以 `PLUGIN_OPTIONS_INVALID` 拒绝安装，问题列表在 `cause` 上。

安装本插件不会访问任何 DOM 全局对象；只有渲染插件调用它的 Feature 时才开始操作页面。

## 选项一览

| 选项 | 默认值 | 作用 |
|---|---|---|
| `layers` | `{ base: 0, sticky: 100, dropdown: 1000, overlay: 1100, modal: 1200, toast: 1300 }` | 每个语义层级的 z-index。页面上已有别的库占用了某段 z-index 时，整体调高这张表 |
| `focus.focusable` | `'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])'` | 判断“可用键盘聚焦”的选择器，用于焦点陷阱和打开时的初始焦点 |
| `focus.restore` | `'previous'` | `previous` 按部件的 `focus.restore` 在关闭时还回焦点；`none` 从不还回 |
| `styles.root` | `null` | 宿主样式表挂到哪里（`adoptedStyleSheets`）：`null` 是当前文档，也可以传一个 `ShadowRoot`，让样式只作用于这个影子树 |
| `layout.persistSizes` | `true` | 是否保存用户拖动后的区域宽度 |
| `layout.storage` | `null` | 宽度存在哪里，需要 `getItem`、`setItem`；`null` 是页面的 `localStorage` |
| `layout.storagePrefix` | `'part-layout:'` | 保存宽度用的键前缀 |
| `observe.visible.threshold` | `0` | `visible`、`hidden` 事件源的默认交叉比例 |
| `observe.visible.rootMargin` | `'0px'` | `visible`、`hidden` 事件源的默认边距 |
| `observe.reachEnd.rootMargin` | `'0px'` | `reach-end` 事件源的默认边距，例如 `'200px'` 表示离底部还有 200 像素就触发 |
| `motion.engines` | `{}` | 额外的动效引擎，按名字给出加载函数，第一次使用时才加载 |
| `motion.engine` | `'waapi'` | 启动时使用的引擎；`waapi` 是内置的 Web Animations 引擎 |
| `motion.reducedMotion` | `'respect'` | `respect` 在系统要求减少动态效果时直接跳到结束状态；`ignore` 照常播放 |
| `motion.exitTimeoutMs` | `1000` | 离场动画最多等多久，超时后渲染器照样移除节点 |

默认值导出为 `DOM_DEFAULTS`（其中 `layers` 即 `LAYER_Z_INDEX`，`motion` 即 `MOTION_DEFAULTS`）。

这些选项只改变运行时行为：无论怎么设置，插件登记进目录的内置修饰符、四个事件源描述和六个动效预设都一样，所以 `partom doctor` 用默认选项检查蓝图，结论与运行时一致。

运行中修改选项走 `host.configure('part-dom', patch)`：宿主用合并后的新选项重新生成插件并替换旧的一代。依赖它的 `part-react` 等插件随之重启，宿主重建全部挂载（挂载句柄不变）。页面上的组件状态会丢失，打开的弹层会关闭，所以这是低频操作，不要用来做主题切换之类的高频变化。

## 增强顺序

需要改变或增加行为时，按下面的顺序找第一个够用的办法：

1. **选项。** 只是换一个数值、策略或可替换的函数（z-index 表、焦点恢复、宽度存哪、观察的默认阈值、动效引擎），改选项即可，不写代码。
2. **Feature 扩展点。** 需要在运行时往插件里登记一个实现：`events.registerSource` 加一种事件源，`events.observe` 在自己的插件代码里订阅事件源，`motion.registerEngine` 加一个动效引擎。这些调用写在你自己的插件里，用宿主在 `onInstall` 交给插件的凭证（`owner`）登记。
3. **新插件。** 要给目录增加新的部件（例如一个图表或一个 canvas 部件），或带来需要按需安装的第三方库，就写一个插件，由它提交部件和实现。

蓝图和远端模块只按 id 引用这些能力（事件名、预设 id、部件 id），原生代码只出现在经过评审的本地插件里。具体流程见 [接入原生浏览器能力](#接入原生浏览器能力)。

## 焦点恢复

声明 `focus: { restore: true }` 的 part 打开时记录当前焦点，关闭时还回去。原元素已被移除时，退到最近的仍存在的可聚焦元素，不落到 `body`。模态 part 打开期间，页面其余顶层元素设为 `inert`。

渲染插件的调用顺序：打开时先 `focus.open` 再 `layer.open`，关闭时先 `layer.close` 再 `focus.close`。

## 层级

- `layer: 'top'` 且元素是 `<dialog>`：用 `showModal()`。
- 已有顶层元素时再打开的弹层：用 popover 进入顶层，所以模态框里的下拉框不会被盖住。
- 其余：按语义层级（`dropdown`、`overlay`、`modal`、`toast` 等）取 z-index，写在专用的 `stacking` 层，不写 `style` 属性。

Esc 只关闭最上层，并通过 `onDismiss` 通知调用方。蓝图不能写 `z-index`（规则 `behavior.no-zindex`）。

## 点击外部关闭

```ts
definePart({
  id: 'menu@1',
  behavior: { layer: 'dropdown', dismiss: { outside: true }, states: { names: ['open'], openState: 'open' } }
})
```

在最上层 part 外部按下指针（`pointerdown`，捕获阶段）时，只关闭最上层，与 Esc 一致。这次点击不会被拦截，照常到达目标。模态对话框点在 `::backdrop` 上时，事件目标是对话框本身，此时按对话框的矩形判断是否在外部。由组件自己管理层级的 part（`managedBy: 'component'`，如 Radix）不经过这里，由组件自己处理。

## 修饰符与事件键简写

订阅可以带修饰符链，修饰符按数组顺序执行，每个都可以拦下事件；全部通过后才派发 effect。修饰符写成 `名称@主版本`，带参数时写成对象：

```json
{ "events": { "click": { "handler": "save@1", "modifiers": ["stop@1", { "id": "debounce@1", "args": { "ms": 200 } }] } } }
```

事件键也可以用点号简写：第一段是事件名，`once`、`capture`、`passive`、`native` 是监听选项，其余每段是一个修饰符（省略主版本时取 `@1`）。下面两种写法等价：

```json
{ "events": { "click.once.stop.outside": { "handler": "close@1" } } }
{ "events": { "click": { "handler": "close@1", "once": true, "modifiers": ["stop@1", "outside@1"] } } }
```

`native` 用于组件事件：不走组件回调，而是在 part 的根元素上监听同名原生事件（例如 `click.native`）。

本插件登记的内置修饰符：

| 修饰符 | 作用 |
|---|---|
| `stop`、`prevent`、`self` | 停止冒泡；取消默认行为；只在事件目标是 part 元素本身时继续 |
| `outside` | 监听挂到文档的捕获阶段，只在点击发生在 part 之外时继续；外层的 `stopPropagation` 挡不住它；只用于 DOM 事件，不能用在模板行上 |
| `enter`、`esc`、`tab`、`space`、`up`、`down`、`delete` | 只在按下对应键时继续（`delete` 同时接受 Delete 与 Backspace） |
| `left`、`right`、`middle` | 键盘事件为方向键，鼠标事件为对应按键 |
| `key` | `{ keys: [...] }`，按 `KeyboardEvent.key` 过滤 |
| `ctrl`、`shift`、`alt`、`meta`、`exact` | 要求按住对应系统键；`exact` 要求只按住订阅里写出的系统键 |
| `debounce`、`throttle` | `{ ms }`，默认 300；防抖只让最后一次通过，节流每个窗口只让第一次通过 |
| `longpress` | 用于 `pointerdown`；`{ ms, tolerance }`，按住足够久且没有移动时派发 `{ x, y, duration }` |
| `swipe` | 用于 `pointerdown`；`{ distance, direction }`，松开时位移足够且方向符合则派发 `{ direction, dx, dy }` |
| `drag` | 用于 `pointerdown`；`{ threshold }`，捕获指针并依次派发 `{ phase: 'start' \| 'move' \| 'end', x, y, dx, dy }` |

双击、触摸、滚动、拖放本身是原生事件（`dblclick`、`touchstart`、`scroll`、`dragstart` 等），直接订阅即可，再按需加修饰符，例如 `scroll.passive.throttle`。

自定义修饰符用 part-host 的 `defineModifier` 定义，经 `definePartPlugin({ modifiers })` 登记。运行时找不到修饰符时，订阅不挂监听，并经 diagnostics 报告 `MODIFIER_UNAVAILABLE`；修饰符代码抛错时报告 `MODIFIER_FAILED`，原错误在 `cause`；这些错误都带 `address`、`event`、`modifier` 字段，便于定位。

## 捕获阶段

```json
{ "events": { "click": { "handler": "track@1", "capture": true } } }
```

`capture`、`once`、`passive` 直接作为原生监听选项。`component` 事件没有捕获阶段，规则 `event.component-no-capture` 会报告。

## 列表事件委托

渲染插件遇到模板宿主时，为模板节点的每个事件在宿主元素上调用一次 `delegate`，行实例自己不挂监听：

```ts
dom.events.delegate('orders/rows/item', listElement, 'click', subscription, declaration)
```

事件到来时，从目标向上找带 `data-part-address` 的元素，找到属于该模板节点的行实例（`orders/rows/item@item:<键>`）后，用这个地址派发；不在任何行内的事件被忽略。`self` 修饰符和行实例元素比较，`stop`、`prevent` 照常生效。

## 样式

每个宿主一张构造样式表，按（层，地址）保存规则并原地更新。一条地址规则同时匹配该地址的所有行实例，所以列表行共享一份样式。蓝图只能通过 part 声明的 `styleHooks` 写样式，值按 hook 类型校验。

## 布局

布局 part（带 `behavior.layout`，见 `@migaia/part-layouts`）由渲染插件创建元素，再在提交期调用 `layout.attach({ blueprintId, node, element, regions, separators, toggles, skip })`，卸载前调用返回的撤销函数。区域元素的 id 用 `layoutRegionId(地址, 区域名)` 生成，渲染期就能写出跳转链接的 `href`。

- **网格**：尺寸写在样式表专用的 `layout` 层（层顺序 `tokens, parts, blueprint, local, layout, stacking`），不写 `style` 属性。可调区域与 `main` 之间各有一条 6 像素的分隔条轨道；`main` 不写尺寸时占满剩余空间；区域内容超出时独立滚动。
- **分隔条**：可用指针拖动，也可聚焦后用方向键调节（每次 10 像素，Shift 50 像素，Home/End 到最小/最大）。朝 `main` 方向移动总是让区域变宽，RTL 页面按视觉方向处理。调整后的宽度默认保存在 `localStorage`（键 `part-layout:<蓝图 id>:<布局地址>:<区域名>`），下次优先使用；存储不可用时只在当前页面内保留，不报错。选项 `layout.persistSizes`、`layout.storage`、`layout.storagePrefix` 可以关闭保存、换成别的存储或换键前缀。
- **折叠**：布局容器宽度小于区域的 `collapseBelow` 时，区域收起成抽屉，布局右上角出现以区域标签命名的开关按钮。抽屉使用浏览器的 Popover API：再按开关、Esc 或点击外部都会关闭，打开时焦点进入抽屉，关闭后回到开关。容器变宽后抽屉自动关闭并恢复原位。
- **F6**：F6 / Shift+F6 在页面上所有未折叠的区域之间移动焦点（焦点不在任何区域时进入第一个或最后一个区域）。每个文档只注册一个监听，多个宿主共用。注意：部分浏览器把 F6 用作地址栏快捷键，页面挂了布局后这个快捷键在页面内不再生效。
- **跳到主内容**：跳转链接平时裁剪成 1 像素，获得键盘焦点时显示在布局左上角。

写渲染插件时也可以用 `stylesheet.setLayout(地址, 规则)` 直接写 `layout` 层：规则的 `target` 为 `root`、`region:<名>`、`separator:<名>`、`toggle:<名>` 或 `skip`，可带 `state: 'focus-visible'`，选择器由本包生成。

## aria

`aria.apply` 写 `data-part-address`、稳定的 `id`、关联属性（地址解析为目标 id）和 `tabindex`。`aria.applyStates` 把由状态派生的值写成 `aria-<名称>`：布尔值写成 `"true"`/`"false"`，`undefined` 和 `null` 移除属性。

## 观察事件

dom 插件内置四个事件源，蓝图在 `facets.events` 里像订阅 `click` 一样订阅它们，`options` 覆盖插件选项里的默认值：

| 事件 | 何时触发 | `detail` | `options` |
|---|---|---|---|
| `visible` | 元素与视口（或滚动容器）的交叉比例达到 `threshold` | `{ ratio }` | `threshold`、`rootMargin`、`root` |
| `hidden` | 比例从达到降到未达到 | `{ ratio }` | `threshold`、`rootMargin`、`root` |
| `resize` | 元素内容盒尺寸变化 | `{ width, height }` | 无 |
| `reach-end` | 元素的末尾进入滚动容器的 `rootMargin` 范围 | `{}` | `rootMargin`、`root` |

```json5
{
  tag: 'order-list@1',
  id: 'list',
  facets: {
    events: {
      visible: { handler: 'track.impression@1', once: true, options: { threshold: 0.5 } },
      'reach-end': { handler: 'orders.load-more@1', options: { rootMargin: '200px', root: '[data-scroll-area]' } },
    },
  },
}
```

- `root` 是选择器：先在元素的祖先里找，再在整个文档里找；找不到时以视口为准。
- 同一组 `(root, rootMargin, threshold)` 的订阅共用一个 `IntersectionObserver`，全部 `resize` 订阅共用一个 `ResizeObserver`；订阅和退订都是常数时间，最后一个订阅退订时断开观察者。一千个元素订阅 `visible` 也只有一个观察者。
- 回调按渲染帧派发，这是浏览器的行为：页面在后台标签或被隐藏时会延后到页面可见再派发，不会丢失。
- 规则 `events.source-options` 按事件源描述里的 JSON Schema 检查 `options`。

## 在插件代码里订阅与登记事件源

图表、图形、动效等插件代码要跟随元素尺寸或可见性时，用 `events.observe` 订阅已登记的事件源，不要自己再建观察者。它和蓝图订阅走同一张登记表、同一个观察者池：

```ts
import { domPlugin, type IDomFeatures } from '@migaia/part-plugin-dom'

// 插件声明依赖：features: { events: defineFeature(..., { events: domPlugin.getFeature('events') }) }
const stop = (features.events as IDomFeatures['events']).observe(element, 'resize', {}, (detail) => {
  const { width, height } = detail as { width: number; height: number }
  chart.resize(width, height)
})
// 元素移除时调用 stop()
```

名字没有登记实现时，`observe` 抛 `EVENT_SOURCE_UNDECLARED`。

要加一种新的事件源，插件做两件事：用 `extensions` 提交一个 `event-source` 描述（`event` 字段就是事件名，`options`、`detail` 是 JSON Schema），再在 `onInstall` 里用 `events.registerSource({ owner, name, subscribe })` 提供实现。`subscribe(element, options, emit)` 开始观察并返回停止函数，每次调用 `emit(detail)` 就派发一次事件。登记规则：

- `owner` 必须是宿主在 `onInstall` 交给这一代插件的凭证；手写的 `{ name }` 以 part-host 的 `OWNER_INVALID` 拒绝。
- 目录里必须已有同一个插件提交的、`event` 等于 `name` 的描述，否则抛 `EVENT_SOURCE_UNDECLARED`。描述进了目录，蓝图、编辑器和 doctor 才知道这个事件存在。
- 另一个插件已经登记了同名事件源时抛 `EVENT_SOURCE_DUPLICATE`；同一个插件的新一代再登记时顶替旧的。
- `registerSource` 返回撤销函数，在这一代结束时调用（`signal` 的 `abort`）。
- `subscribe` 抛错时报告 `EVENT_SOURCE_FAILED`，只有这一个订阅不生效。

完整示例见 [接入原生浏览器能力](#接入原生浏览器能力)。

## 动效

节点的 `motion` 配置组按触发时机各写一段动画，由渲染插件在提交时接上：

| 触发 | 何时播放 |
|---|---|
| `enter` | 节点第一次挂载 |
| `exit` | 节点移除之前；渲染器等动画结束（最多 `motion.exitTimeoutMs`）再移除它 |
| `hover` | 指针进入时播放，离开时倒放 |
| `press` | 按下时播放，松开或取消时倒放 |
| `visible` | 节点进入视口（经 `visible` 事件源） |
| `state` | 绑定的值变化时，按值的字符串形式从 `values` 里选一段播放 |

每段动画写 `preset`（预设 id）或 `keyframes`（Web Animations 关键帧，键是驼峰写法的 CSS 属性），再加可选的 `duration`、`delay`（毫秒，0–10000）、`easing`、`iterations`（正数或 `'infinite'`）和 `stagger`（模板行按行号依次延迟）：

```json5
{
  tag: 'card@1',
  id: 'card',
  facets: {
    motion: {
      enter: { preset: 'fade-up@1', stagger: 40 },
      exit: { preset: 'fade@1', duration: 150 },
      hover: { keyframes: [{ transform: 'translateY(0)' }, { transform: 'translateY(-2px)' }], duration: 120 },
      state: {
        bind: { $state: 'page.status' },
        values: { error: { preset: 'pulse@1', iterations: 2 } },
      },
    },
  },
}
```

内置预设（导出为 `BUILTIN_PRESETS`）：`fade@1`、`fade-up@1`、`scale-in@1`、`slide-left@1`、`slide-right@1`、`pulse@1`。预设是目录里 `motion-preset` 种类的定义，项目可以用 `extensions` 提交自己的预设：

```ts
definePartPlugin({
  name: 'brand-motion',
  extensions: [
    {
      descriptor: {
        kind: 'motion-preset',
        id: 'brand-pop@1',
        keyframes: [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }],
        duration: 220,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      }
    }
  ]
})
```

- 规则 `motion.schema` 检查 `motion` 的形状：关键帧的键必须是 CSS 属性（不能是 `onclick` 之类），时长在范围内，`preset` 与 `keyframes` 只写一个；`motion.preset-exists` 检查引用的预设在目录里。
- 系统要求减少动态效果且 `motion.reducedMotion` 为 `respect` 时，动画直接跳到结束状态。
- 节点下一次播放时，引用的预设已经不在目录里（提供它的插件被卸载），这次播放跳过并报告 `MOTION_PRESET_MISSING`。
- 引擎的 `animate` 抛错或动画失败时报告 `MOTION_ENGINE_FAILED`，元素保持结束状态。

渲染插件和其他插件经 Feature `motion` 控制动效：`attach(node, element, rowIndex)` 在提交时接上节点（返回撤销函数）、`play(address, element, trigger, value?)` 播放并返回句柄（`finished`、`cancel()`、`reverse()`）、`reverse(address)`、`use(name)` 切换引擎、`current()`、`engines()`、`registerEngine({ owner, name, load })`。

## GSAP 引擎

GSAP 引擎在子入口 `@migaia/part-plugin-dom/motion-gsap`，主入口不引用 `gsap`。它只依赖 `gsap` 的类型，`gsap` 对象由你传入，通常写成按需加载：

```ts
import { domPlugin } from '@migaia/part-plugin-dom'

domPlugin({
  motion: {
    engines: {
      gsap: () =>
        Promise.all([import('@migaia/part-plugin-dom/motion-gsap'), import('gsap')]).then(
          ([{ gsapEngine }, { gsap }]) => gsapEngine(gsap)
        )
    },
    engine: 'gsap'
  }
})
```

- 关键帧转换成一条 GSAP 时间线：第一帧用 `set`，之后每帧一个 `to`，平分 `duration`。
- 引擎在第一次使用时才加载；加载完成前的动画由内置的 Web Animations 引擎播放。
- 也可以运行中切换：`motion.use('gsap')`。正在播放的动画留在原来的引擎上；名字没有登记时抛 `MOTION_ENGINE_UNKNOWN`；加载失败时报告并抛出 `MOTION_ENGINE_FAILED`，继续使用原来的引擎。
- 其他插件可以用 `motion.registerEngine({ owner, name, load })` 登记引擎；另一个插件登记过同名引擎时抛 `MOTION_ENGINE_DUPLICATE`。

## 接入原生浏览器能力

蓝图和远端模块只保存元数据：事件名、预设 id、部件 id 和它们的属性。浏览器原生代码只放在经过评审的本地插件里，蓝图按 id 引用它。需要一项浏览器能力时：

1. **先查目录。** 打开站内编辑器的目录标签，或看 `partom doctor` 的输出，确认是否已有对应的事件源、动效预设或部件。有就直接在蓝图里引用。
2. **没有时，按 [增强顺序](#增强顺序) 选位置。** 只是参数不同就改插件选项；要在运行时登记一种实现，就用 Feature 扩展点（`events.registerSource`、`motion.registerEngine`）；要新增部件（例如一个图表库或一个 canvas 部件），就写一个提交部件的插件。
3. **写本地代码，提交描述。** 事件源和预设用 `extensions` 提交描述，部件用 `parts`。描述进了目录，蓝图、编辑器、doctor 和远端下发检查才能认出这个能力。
4. **评审后合入项目。** 不在蓝图或远端模块里直接写原生代码绕过这一步；远端模块的受限档本来也不能访问 `window` 和 DOM。

下面是一个完整的项目插件：它声明 `long-press@1` 描述，并登记 `long-press` 事件源的实现。按住元素达到 `ms` 毫秒（订阅的 `options.ms`，没写时用插件选项，默认 500）就派发一次 `long-press`：

```ts
import { defineFeature } from '@migaia/plugin-host/features'
import {
  definePartPluginFactory,
  type IGenerationSignal,
  type IPartPluginBody,
  type IPluginOwner
} from '@migaia/part-host'
import { domPlugin, type IDomFeatures, type IEventSourceEmit } from '@migaia/part-plugin-dom'

/** Options of the long-press plugin. */
export type ILongPressOptions = { readonly ms: number }

/** Descriptor blueprints reference: the `long-press` event with its options. */
const LONG_PRESS = {
  kind: 'event-source',
  id: 'long-press@1',
  event: 'long-press',
  detail: { type: 'object' },
  options: { type: 'object', properties: { ms: { type: 'number' } } }
} as const

/** One long-press subscription: fires after holding the pointer for `ms`. */
class LongPress {
  /** Watched element. */
  readonly #element: Element
  /** Hold time. */
  readonly #ms: number
  /** Emits the event. */
  readonly #emit: IEventSourceEmit
  /** Pending timer. */
  #timer: ReturnType<typeof setTimeout> | undefined

  /** Starts listening for presses. */
  constructor(element: Element, ms: number, emit: IEventSourceEmit) {
    this.#element = element
    this.#ms = ms
    this.#emit = emit
    element.addEventListener('pointerdown', this)
    element.addEventListener('pointerup', this)
    element.addEventListener('pointerleave', this)
  }

  /** Starts the timer on press and cancels it on release. */
  handleEvent(event: Event): void {
    clearTimeout(this.#timer)
    if (event.type === 'pointerdown') this.#timer = setTimeout(() => this.#emit({}), this.#ms)
  }

  /** Stops listening. */
  stop(): void {
    clearTimeout(this.#timer)
    this.#element.removeEventListener('pointerdown', this)
    this.#element.removeEventListener('pointerup', this)
    this.#element.removeEventListener('pointerleave', this)
  }
}

/** Starts one subscription with the subscription's `ms` or the plugin default. */
function subscribeLongPress(
  defaults: ILongPressOptions,
  element: Element,
  options: Readonly<Record<string, unknown>>,
  emit: IEventSourceEmit
): () => void {
  /** Press of the subscription. */
  const press = new LongPress(
    element,
    typeof options.ms === 'number' ? options.ms : defaults.ms,
    emit
  )
  return () => press.stop()
}

/** Registers the source with this generation's credential; the revoke runs when it ends. */
function registerLongPress(
  defaults: ILongPressOptions,
  events: IDomFeatures['events'],
  signal: IGenerationSignal,
  owner: IPluginOwner
): void {
  /** Revoke of the registration. */
  const revoke = events.registerSource({
    owner,
    name: 'long-press',
    subscribe: (element, options, emit) => subscribeLongPress(defaults, element, options, emit)
  })
  signal.addEventListener('abort', revoke, { once: true })
}

/** Plugin content: the descriptor, the dom events Feature and the registration. */
function longPressBody(options: ILongPressOptions): IPartPluginBody {
  return {
    extensions: [{ descriptor: LONG_PRESS }],
    features: {
      events: defineFeature((_core, deps: { readonly events: unknown }) => deps.events as object, {
        events: domPlugin.getFeature('events')
      } as never)
    },
    onInstall: (features, signal, owner) =>
      registerLongPress(options, features.events as IDomFeatures['events'], signal, owner)
  }
}

/** Project plugin adding the `long-press` event source. */
export const longPressPlugin = definePartPluginFactory<'long-press', ILongPressOptions>({
  name: 'long-press',
  defaults: { ms: 500 },
  setup: longPressBody
})
```

放进项目后，蓝图就能订阅它：

```json5
{ tag: 'order-row@1', id: 'row', facets: { events: { 'long-press': { handler: 'orders.context-menu@1', options: { ms: 600 } } } } }
```

插件里的几处要点：描述与实现由同一个插件提交；登记用 `onInstall` 收到的 `owner`；撤销挂在这一代的 `signal` 上，插件被替换或卸载时自动撤销；默认时长是插件选项，可以在宿主级 `config: { 'long-press': { ms: 400 } }` 或项目参数里改。

## 请求层

宿主是运行时中立的：它按接口表组装请求、跑拦截器、管资源缓存，但不调用 `fetch`，也不读窗口焦点或网络状态。本包提供这两样。

**传输。** `httpFetchPlugin()` 是一个单独的插件，把宿主的传输槽填成 `FetchTransport`：

```ts
import { domPlugin, httpFetchPlugin } from '@migaia/part-plugin-dom'

const host = await createPartHost({ plugins: [domPlugin(), httpFetchPlugin(), reactPlugin(), project.plugin()] })
```

- `FetchTransport.send(request, signal)` 用请求的方法、头和编码后的 body（`bodyText`）调用 `fetch`，并把 `signal` 交给它，所以中止的读取会让 `fetch` 以中止原因拒绝。
- 它交回 `{ status, statusText, headers, body }`：头的键转为小写，body 是响应文本（空响应为 `''`）。解码 JSON、按 `result` 检查、把非 2xx 变成 `HTTP_REQUEST_FAILED` 都由宿主做。
- 一个宿主只有一个传输。要换实现，不装 `httpFetchPlugin()`，改装 `defineHttpTransport({ send })`（`@migaia/part-host`），例如包一层 axios。
- 宿主在每次请求时读当前传输：没装时这次请求以 `HTTP_TRANSPORT_MISSING` 失败，之后再装也能用，与插件顺序无关。

**环境服务。** `domPlugin` 的页面集成提供宿主服务 `part.environment`（`PageEnvironment`）：

| 字段 | 取值 |
|---|---|
| `focused` | `document.hasFocus()` |
| `online` | `navigator.onLine` |
| `visible` | `document.visibilityState === 'visible'` |
| `subscribe(listener)` | 窗口 `focus`、`blur`、`online`、`offline` 与文档 `visibilitychange` 时调用；有监听者时才挂这些浏览器监听 |

资源的 `query` 块里 `refetchOnFocus`、`refetchOnReconnect`、`pollInBackground` 读这个服务：窗口回到前台或网络恢复时重新读取过期的资源，页面隐藏时按 `pollInBackground` 决定是否继续轮询。内置引擎、TanStack 与 ahooks 引擎都从它取信号。没装 `domPlugin` 的宿主（例如 Node 里的测试）没有这个服务：这些选项不起作用，内置引擎只报告一次诊断 `ENVIRONMENT_MISSING`（`part.host`），不抛出。

接口表、拦截器与读取选项的写法见 [part-host 使用手册的请求层一节](../part-host/USEGUIDE.md)。

## 页面集成

dom 插件给运行时中立的宿主提供页面能力（经宿主服务登记，宿主不碰 DOM）：

- 对话框容器 `part.dialog-outlet`：每个确认对话框一个挂在 `document.body` 末尾的普通 `<div>`，模态与焦点由确认片段里的组件负责。
- 本地存储 `part.local-storage`：`persist: 'local'` 状态用它读写。
- 文档 `part.document`：最后挂载的蓝图的 `title` 写进 `document.title`（路由条目的 `title` 覆盖它），路由挂载后按 `focus` 聚焦。
- 离开提示：有未保存来源时 `beforeunload` 请求浏览器确认；事件源 `page-leave`（订阅键不能带 `.`）在同一时刻发出 `{ dirty, labels }`。

## 输入事件详情与可取消事件

订阅原生 `input`、`change` 的表单控件时，详情是冻结的 `{ value?, checked?, files? }`，所以 `{ $event: 'value' }` 能读到输入值；复选框与单选带 `checked`；声明 `files: true` 的事件得到带 `blob()` 句柄的文件列表。事件源按声明的 `cancelable` 发出事件，`prevent@1` 可以取消它们；`prevent@1` 也适用于组件事件，`cancelsComponentEvent(subscription)` 供渲染器同步判断。

## 全局错误捕获

`domPlugin({ captureNativeErrors: true })` 把浏览器的 `error` 与 `unhandledrejection` 交给宿主唯一的错误出口，来源为 `native`：`onError` 收到它们，根蓝图订阅的 `part:error` 也会分派。缺省 `false`，因为应用自己装的上报库可能已经监听这两个事件，两者同时打开会收到两次。同一个错误对象已经由效果链报告过时不再报告。抛出的值不是对象（如 `reject('x')`）或是跨源脚本错误时，包成 `NATIVE_ERROR`（原值在 `cause`）。卸载插件时移除监听。

## 窗口效果

打开新窗口必须在用户点击的同步阶段进行，否则浏览器会拦截。三个同步平台效果负责这件事，窗口句柄放在宿主的句柄登记表里（宿主换代时清空，窗口本身不关闭）：

| 效果 | 参数 | 结果 |
|---|---|---|
| `part.window.open@1` | `to` 或 `href`、`target`（缺省 `_blank`）、`window` 特性 | `{ window }` 句柄；`_blank` 缺省 `noopener`，之后要导航的窗口打开后清掉 `opener` |
| `part.window.navigate@1` | `window`、`to` 或 `href` | 用 `location.replace` 把窗口送到地址 |
| `part.window.close@1` | `window` | 关闭；重复调用正常兑现 |

典型用法：先在点击里打开空白窗口，等异步取到地址，再把地址设进同一个窗口。失败时 `catch` 列表先关掉已打开的窗口（弹窗被拦截时没有窗口，`when` 跳过这一步），再显示一条提示。

```json
{ "handler": "part.window.open@1", "args": { "target": "_blank", "window": { "noopener": true } },
  "then": [
    { "handler": "cmd.editor.launch@1", "args": { "project": { "$route": "params.project" } } },
    { "handler": "part.window.navigate@1", "args": { "window": { "$origin": "window" }, "href": { "$previous": "url" } } }
  ],
  "catch": [
    { "when": { "$origin": "window" }, "handler": "part.window.close@1", "args": { "window": { "$origin": "window" } } },
    { "handler": "toast.show@1", "args": { "type": "error", "title": { "$error": "message" } } }
  ] }
```

规则 `navigate.window-first` 要求打开窗口的效果是订阅的第一步、且订阅不带 `debounce@1`/`throttle@1`；`navigate.window-queue` 禁止这类订阅用 `concurrency: 'queue'`（排队后用户激活可能已过期）。

## 效果调度

`domPlugin()` 缺省把浏览器调度实现装成宿主的调度服务（选项 `scheduler`，缺省 `true`；设为 `false` 时保留别的实现，也可以单独装 `browserScheduler()`）。订阅链步骤的 `schedule` 在浏览器里这样运行：

| 模式 | 浏览器有该 API 时 | 没有时（退回） |
| --- | --- | --- |
| `task` | `scheduler.postTask(fn, { priority, delay, signal })`，`signal` 就是链的 signal | 有 `delay` 用 `setTimeout(delay)`，否则发一条 `MessageChannel` 消息 |
| `yield` | `scheduler.yield()` | `setTimeout(0)` |
| `frame` | `requestAnimationFrame` | — |
| `idle` | `requestIdleCallback(fn, { timeout })` | `setTimeout(0)` |
| `microtask` | `queueMicrotask` | — |

API 是否存在在调度器创建时检测一次。用了退回做法时，每个宿主、每种（模式，退回做法）报告一次 `part.dom` 的 `SCHEDULE_FALLBACK`（`detail` 为 `{ mode, fallback }`），链的结果不变。

浏览器支持（2026-11-23 依 MDN browser-compat-data）：`scheduler.postTask` 在 Chrome/Edge 94+、Firefox 142+；`scheduler.yield` 在 Chrome/Edge 129+、Firefox 142+；`requestIdleCallback` 在 Chrome/Edge 47+、Firefox 55+。Safari（以及 iOS 上所有浏览器）三者都没有，`task`、`yield`、`idle` 一律走退回。退回的差别：

- `MessageChannel` 没有优先级，三种优先级按先进先出运行；中止时消息照常送达，只是不再运行步骤。
- `setTimeout(0)` 的让出排到计时器队列末尾，比 `scheduler.yield()` 更“长”；嵌套计时器最小间隔约 4 ms，后台标签页被节流到 1 秒以上。
- `idle` 退回不等浏览器空闲，作为普通任务尽快运行，`timeout` 不起作用。

大的 `state.patch@1` 在页面可见时约每 5 ms 让出一次主线程；页面隐藏时不让出（没有需要保持响应的输入，退回计时器在后台也会被节流）。`frame` 步骤在页面隐藏时一直等待，只用于可见页面的布局读写。

## 错误码

source 为 `part.dom`：

- `NATIVE_ERROR`：捕获到的原生错误不是对象或来自跨源脚本；原值在 `cause`。
- `WINDOW_BLOCKED`：浏览器拦截了弹窗，或调用时已没有用户激活（`reason: 'activation'`）。
- `WINDOW_UNKNOWN`：句柄不在登记表里。
- `WINDOW_CLOSED`：窗口已被关闭；句柄随之删除。
- `WINDOW_TARGET_INVALID`：`to` 不是站内路径或 `href` 不是 `http:`/`https:` 地址。
- `CUSTOM_EVENT_UNNAMESPACED`：自定义事件名缺少插件名前缀。
- `STYLESHEET_UNSUPPORTED`：环境没有构造样式表。
- `MODIFIER_UNAVAILABLE`：订阅引用的修饰符已不在目录中（提供它的插件被卸载）；只报告，不挂监听。
- `MODIFIER_FAILED`：修饰符的 `create`、`place`、`handle` 或 `dispose` 抛错；原错误在 `cause`。
- `MODIFIER_PLACEMENT_DELEGATED`：模板行的委托订阅里用了会移动监听位置的修饰符；委托监听始终在模板宿主上。
- `EVENT_SOURCE_DUPLICATE`：另一个插件已登记同名事件源。
- `EVENT_SOURCE_UNDECLARED`：登记或订阅的事件源在目录中没有同一插件提交的描述，或没有登记实现。
- `EVENT_SOURCE_FAILED`：事件源的 `subscribe` 抛错；只有这一个订阅不生效。
- `MOTION_ENGINE_FAILED`：引擎加载失败、`animate` 抛错或动画失败；元素保持结束状态。
- `MOTION_ENGINE_UNKNOWN`：`motion.use` 的引擎名没有登记。
- `MOTION_PRESET_MISSING`：动画引用的预设已不在目录中；这次播放跳过。
- `MOTION_ENGINE_DUPLICATE`：另一个插件已登记同名引擎。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式）。

```bash
pnpm --filter @migaia/part-plugin-dom run fmt
pnpm --filter @migaia/part-plugin-dom run lint
pnpm --filter @migaia/part-plugin-dom run typecheck
pnpm --filter @migaia/part-plugin-dom run test
```


## `<html lang>` 自动同步

安装 `domPlugin()` 后，通过 `part.locale.set@1` 切换语言会自动更新 `<html lang>`，无需额外配置。
