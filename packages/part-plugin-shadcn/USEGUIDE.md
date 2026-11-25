# @migaia/part-plugin-shadcn 使用手册

[English](./USEGUIDE.en.md) · [README](./README.md)

## 组件与部件

每行一个官方组件：它的部件（`@1` 省略）以及片段和效果。部件之间的父子约束写在各自描述的 `editor.drop.parents` 与父部件插槽的 `accepts` 里，物料面板据此只给出合法位置。

| 组件 | 部件 | 片段 / 效果 |
|---|---|---|
| `accordion` | `accordion-root`, `accordion-item`, `accordion-trigger`, `accordion-content` | — |
| `alert` | `alert-root`, `alert-title`, `alert-description` | — |
| `alert-dialog` | `alert-dialog-root`, `alert-dialog-trigger`, `alert-dialog-content`, `alert-dialog-header`, `alert-dialog-footer`, `alert-dialog-title`, `alert-dialog-description`, `alert-dialog-action`, `alert-dialog-cancel` | `confirm-dialog` |
| `aspect-ratio` | `aspect-ratio` | — |
| `attachment` | `attachment-root`, `attachment-media`, `attachment-content`, `attachment-title`, `attachment-description`, `attachment-actions`, `attachment-action`, `attachment-trigger`, `attachment-group` | — |
| `avatar` | `avatar-root`, `avatar-image`, `avatar-fallback` | — |
| `badge` | `badge` | — |
| `breadcrumb` | `breadcrumb-root`, `breadcrumb-list`, `breadcrumb-item`, `breadcrumb-link`, `breadcrumb-page`, `breadcrumb-separator`, `breadcrumb-ellipsis` | — |
| `bubble` | `bubble-root`, `bubble-content`, `bubble-reactions`, `bubble-group` | — |
| `button` | `button` | — |
| `button-group` | `button-group-root`, `button-group-text`, `button-group-separator` | — |
| `calendar` | `calendar` | — |
| `card` | `card-root`, `card-header`, `card-title`, `card-description`, `card-action`, `card-content`, `card-footer` | — |
| `carousel` | `carousel-root`, `carousel-content`, `carousel-item`, `carousel-previous`, `carousel-next` | — |
| `chart` | — | `chart` |
| `checkbox` | `checkbox` | — |
| `code-block` | `code-block-root`, `code-block-header`, `code-block-title`, `code-block-actions`, `code-block-copy-button`, `code-block-content`, `code-block-line`, `code-block-footer` | — |
| `collapsible` | `collapsible-root`, `collapsible-trigger`, `collapsible-content` | — |
| `combobox` | — | `combobox` |
| `command` | `command-root`, `command-input`, `command-list`, `command-empty`, `command-group`, `command-item`, `command-separator`, `command-shortcut` | `command-dialog` |
| `context-menu` | `context-menu-root`, `context-menu-trigger`, `context-menu-content`, `context-menu-item`, `context-menu-checkbox-item`, `context-menu-radio-group`, `context-menu-radio-item`, `context-menu-label`, `context-menu-separator`, `context-menu-shortcut`, `context-menu-group`, `context-menu-sub`, `context-menu-sub-trigger`, `context-menu-sub-content` | — |
| `data-table` | — | `data-table` |
| `date-picker` | — | `date-picker` |
| `dialog` | `dialog-root`, `dialog-trigger`, `dialog-content`, `dialog-header`, `dialog-footer`, `dialog-title`, `dialog-description`, `dialog-close` | — |
| `direction` | `direction-provider` | — |
| `drawer` | `drawer-root`, `drawer-trigger`, `drawer-content`, `drawer-header`, `drawer-footer`, `drawer-title`, `drawer-description`, `drawer-close` | — |
| `dropdown-menu` | `dropdown-menu-root`, `dropdown-menu-trigger`, `dropdown-menu-content`, `dropdown-menu-item`, `dropdown-menu-checkbox-item`, `dropdown-menu-radio-group`, `dropdown-menu-radio-item`, `dropdown-menu-label`, `dropdown-menu-separator`, `dropdown-menu-shortcut`, `dropdown-menu-group`, `dropdown-menu-sub`, `dropdown-menu-sub-trigger`, `dropdown-menu-sub-content` | — |
| `empty` | `empty-root`, `empty-header`, `empty-media`, `empty-title`, `empty-description`, `empty-content` | — |
| `field` | `field-root`, `field-content`, `field-label`, `field-title`, `field-description`, `field-error`, `field-group`, `field-legend`, `field-separator`, `field-set` | — |
| `hover-card` | `hover-card-root`, `hover-card-trigger`, `hover-card-content` | — |
| `input` | `input` | — |
| `input-group` | `input-group-root`, `input-group-addon`, `input-group-button`, `input-group-text`, `input-group-input`, `input-group-textarea` | — |
| `input-otp` | `input-otp-root`, `input-otp-group`, `input-otp-slot`, `input-otp-separator` | — |
| `item` | `item-root`, `item-media`, `item-content`, `item-title`, `item-description`, `item-actions`, `item-header`, `item-footer`, `item-group`, `item-separator` | — |
| `kbd` | `kbd`, `kbd-group` | — |
| `label` | `label` | — |
| `marker` | `marker-root`, `marker-content`, `marker-icon` | — |
| `menubar` | `menubar-root`, `menubar-menu`, `menubar-trigger`, `menubar-content`, `menubar-item`, `menubar-checkbox-item`, `menubar-radio-group`, `menubar-radio-item`, `menubar-label`, `menubar-separator`, `menubar-shortcut`, `menubar-group`, `menubar-sub`, `menubar-sub-trigger`, `menubar-sub-content` | — |
| `message` | `message-root`, `message-avatar`, `message-content`, `message-group`, `message-header`, `message-footer` | — |
| `message-scroller` | `message-scroller-root`, `message-scroller-viewport`, `message-scroller-content`, `message-scroller-item`, `message-scroller-button` | — |
| `native-select` | `native-select`, `native-select-option`, `native-select-optgroup` | — |
| `navigation-menu` | `navigation-menu-root`, `navigation-menu-list`, `navigation-menu-item`, `navigation-menu-trigger`, `navigation-menu-content`, `navigation-menu-link`, `navigation-menu-indicator` | — |
| `pagination` | `pagination-root`, `pagination-content`, `pagination-item`, `pagination-link`, `pagination-previous`, `pagination-next`, `pagination-ellipsis` | — |
| `popover` | `popover-root`, `popover-trigger`, `popover-content`, `popover-anchor` | — |
| `progress` | `progress` | — |
| `questionnaire` | `questionnaire-root`, `questionnaire-item`, `questionnaire-title`, `questionnaire-description`, `questionnaire-choices`, `questionnaire-choice`, `questionnaire-input`, `questionnaire-error`, `questionnaire-progress`, `questionnaire-actions`, `questionnaire-previous`, `questionnaire-next`, `questionnaire-skip`, `questionnaire-submit` | — |
| `radio-group` | `radio-group-root`, `radio-group-item` | — |
| `resizable` | `resizable-panel-group`, `resizable-panel`, `resizable-handle` | — |
| `scroll-area` | `scroll-area` | — |
| `select` | `select-root`, `select-trigger`, `select-value`, `select-content`, `select-group`, `select-label`, `select-item`, `select-separator` | — |
| `separator` | `separator` | — |
| `sheet` | `sheet-root`, `sheet-trigger`, `sheet-content`, `sheet-header`, `sheet-footer`, `sheet-title`, `sheet-description`, `sheet-close` | — |
| `sidebar` | `sidebar-provider`, `sidebar-root`, `sidebar-header`, `sidebar-footer`, `sidebar-content`, `sidebar-group`, `sidebar-group-label`, `sidebar-group-action`, `sidebar-group-content`, `sidebar-menu`, `sidebar-menu-item`, `sidebar-menu-button`, `sidebar-menu-action`, `sidebar-menu-sub`, `sidebar-menu-sub-item`, `sidebar-menu-sub-button`, `sidebar-menu-badge`, `sidebar-menu-skeleton`, `sidebar-inset`, `sidebar-trigger`, `sidebar-rail`, `sidebar-separator`, `sidebar-input` | — |
| `skeleton` | `skeleton` | — |
| `slider` | `slider` | — |
| `spinner` | `spinner` | — |
| `switch` | `switch` | — |
| `table` | `table-root`, `table-header`, `table-body`, `table-footer`, `table-row`, `table-head`, `table-cell`, `table-caption` | — |
| `tabs` | `tabs-root`, `tabs-list`, `tabs-trigger`, `tabs-content` | — |
| `textarea` | `textarea` | — |
| `toast` | `toaster` | `toast.show`, `toast.dismiss` |
| `toggle` | `toggle` | — |
| `toggle-group` | `toggle-group-root`, `toggle-group-item` | — |
| `tooltip` | `tooltip-provider`, `tooltip-root`, `tooltip-trigger`, `tooltip-content` | — |
| `trace` | `trace-root`, `trace-line`, `trace-icon`, `trace-title`, `trace-description`, `trace-collapsible`, `trace-collapsible-trigger`, `trace-collapsible-content` | — |
| `typography` | `typeset`, `text` | — |

## 事件与关闭方式

事件名一律小写短横线。Radix 回调改名为组件事件：`open-change` → `{ open }`、`value-change` → `{ value }`、`checked-change` 与 `pressed-change` → `{ checked }`、`select` → `{ value }`；原生交互用 DOM 事件 `click`、`input`、`change`、`focus`、`blur`。覆盖层内容的 `escape-key-down` 与 `pointer-down-outside` 可取消：订阅带 `prevent@1` 时，对话框不因 Esc 或点外部而关闭。`input@1` 与 `input-group-input@1` 在 `type: 'file'` 时发出 `files-change`，详情 `{ files }`。

五个覆盖层内容部件（`alert-dialog-content@1`、`dialog-content@1`、`sheet-content@1`、`drawer-content@1`、`popover-content@1`）都接受属性 `dismiss: { escape?: boolean, outside?: boolean }`，按实例覆盖关闭方式：

- 省略时沿用部件默认值（与 `behavior.dismiss` 一致）：`alert-dialog-content@1` 为 `{ escape: true, outside: false }`，其余四个为 `{ escape: true, outside: true }`。
- `escape: false` 阻止按 Escape 关闭；`outside: false` 阻止点遮罩或框外关闭，`outside: true` 允许点遮罩或框外关闭。
- `escape-key-down` 与 `pointer-down-outside` 仍照常触发且可由订阅方的 `prevent@1` 取消。

受控写法：把 `open`（或 `value`、`checked`）绑定到状态，订阅对应事件写回，值取 `{ $event: 'open' }`。不绑定时组件自己管理状态，`defaultOpen`、`defaultValue` 给初值。

## 主题令牌

样式表只读 shadcn 的令牌变量（`--background`、`--foreground`、`--primary`、`--border`、`--radius`、`--chart-1`…`--chart-5`、`--sidebar-*` 等，名称见导出的 `ShadcnToken`）。在任意祖先元素上覆盖这些变量即可换主题；令牌缺失时每个 `var()` 都带亮色兜底值。样式表还把 `--chart-1…5` 映射成 part-plugin-chart 读取的 `--chart-palette`、`--chart-primary` 等变量，图表跟随同一主题。

排版用官方 Typeset 规则：把内容放进 `typeset@1`（`variant: 'docs'` 用文档排版），里面用 `text@1` 写标题、段落、引用等。

## 确认对话框

`confirm-dialog@1` 是 `part.confirm@1` 缺省挂载的片段，参数名与该效果一致：`name`、`title`、`body`、`danger`、`match`、`choices`、`fields`、`detail`、`initial`、`dismiss`。取消按钮固定存在；默认情况下关闭图标（若有）、取消按钮和按 Escape 会关闭并回传 `{ choice: null, values }`，点遮罩或框外不关闭且不分派结果。传入 `dismiss` 时透传给 `alert-dialog-content@1`（如 `dismiss: { outside: true }` 允许点遮罩关闭并回传 `null`，`dismiss: { escape: false }` 禁用 Escape 关闭）。元素钩子名从本包导入：

```ts
import { PartDialogAttribute } from '@migaia/part-plugin-shadcn'
// data-part-dialog、data-part-confirm、data-part-field、data-part-choice
```

## 通知

页面根放一个 `toaster@1`（可带 `id`），效果 `toast.show@1` 显示通知并返回 id，`toast.dismiss@1` 关闭。通知区尚未挂载时调用会排队，5 秒内挂载则按顺序显示，否则以 `TOASTER_MISSING` 拒绝。

通知关闭交互沿用底层 sonner 支持的选项，默认值保持不变：

- `toaster@1`：`duration`（自动消失毫秒数，默认 4000）、`closeButton`（是否显示关闭按钮，默认 `false`）、`swipeDirections`（允许滑动关闭的方向列表 `'top' | 'right' | 'bottom' | 'left'`，省略时按 `position` 决定，传 `[]` 禁用滑动关闭）。
- `toast.show@1`：`duration`（单条自动消失毫秒数）、`closeButton`（单条是否显示关闭按钮）、`dismissible`（单条是否允许滑动或手动关闭，默认 `true`）。

## 错误码（`part.ui`）

| 码 | 情形 |
|---|---|
| `TOASTER_MISSING` | `toast.show@1` 等待 5 秒后仍没有目标通知区 |
| `TOASTER_DUPLICATE` | 同一 id 的第二个 `toaster@1`：不渲染，只报告 |
| `HIGHLIGHT_FAILED` | Code Block 加载 shiki 或高亮失败：按纯文本显示并报告 |
