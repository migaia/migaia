# @migaia/part-plugin-shadcn user guide

[中文](./USEGUIDE.md) · [README](./README.en.md)

## Components and parts

One row per official component: its parts (`@1` left out) and its fragments and effects. Which part may contain which is written in each descriptor's `editor.drop.parents` and in the parent's slot `accepts`, so the palette only offers legal positions.

| Component | Parts | Fragments / effects |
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

## Events and dismissal

Event names are lowercase with hyphens. Radix callbacks become component events: `open-change` → `{ open }`, `value-change` → `{ value }`, `checked-change` and `pressed-change` → `{ checked }`, `select` → `{ value }`. Native interactions use the DOM events `click`, `input`, `change`, `focus` and `blur`. The `escape-key-down` and `pointer-down-outside` events of overlay content are cancelable: with `prevent@1` on the subscription the dialog does not close on Escape or an outside click. `input@1` and `input-group-input@1` emit `files-change` with `{ files }` when `type` is `file`.

The five overlay content parts (`alert-dialog-content@1`, `dialog-content@1`, `sheet-content@1`, `drawer-content@1`, `popover-content@1`) accept `dismiss: { escape?: boolean, outside?: boolean }` to configure dismissal per instance:

- When omitted, the part's default applies (matching `behavior.dismiss`): `{ escape: true, outside: false }` for `alert-dialog-content@1` and `{ escape: true, outside: true }` for the other four.
- `escape: false` prevents Escape from closing; `outside: false` prevents outside/overlay clicks from closing, while `outside: true` enables them.
- `escape-key-down` and `pointer-down-outside` remain cancelable component events, so a subscriber with `prevent@1` still stops the close.

Controlled use: bind `open` (or `value`, `checked`) to state and write it back from the matching event with `{ $event: 'open' }`. Unbound, the component keeps its own state and `defaultOpen` or `defaultValue` set the start.

## Theme tokens

The stylesheet only reads shadcn token variables (`--background`, `--foreground`, `--primary`, `--border`, `--radius`, `--chart-1`…`--chart-5`, `--sidebar-*` and so on; the names are exported as `ShadcnToken`). Override them on any ancestor to change the theme; every `var()` falls back to the light value when a token is missing. The stylesheet also maps `--chart-1…5` to the `--chart-palette`, `--chart-primary` and other variables part-plugin-chart reads, so charts follow the same theme.

Typography uses the official Typeset rules: put content in `typeset@1` (`variant: 'docs'` for documentation spacing) and write headings, paragraphs and quotes with `text@1`.

## Confirm dialog

`confirm-dialog@1` is the fragment `part.confirm@1` mounts by default; its parameters have the effect's names: `name`, `title`, `body`, `danger`, `match`, `choices`, `fields`, `detail`, `initial`, `dismiss`. The cancel button is always present; by default, a close icon (if present), the cancel button, and Escape close the dialog and resolve `{ choice: null, values }`, while clicking the overlay or outside changes nothing and dispatches nothing. `dismiss` is forwarded to `alert-dialog-content@1` (for example `dismiss: { outside: true }` lets overlay clicks resolve `null`, and `dismiss: { escape: false }` disables Escape dismissal). Import the element hook names from this package:

```ts
import { PartDialogAttribute } from '@migaia/part-plugin-shadcn'
// data-part-dialog, data-part-confirm, data-part-field, data-part-choice
```

## Notifications

Place a `toaster@1` (optionally with an `id`) at the page root; `toast.show@1` shows a toast and resolves with its id, `toast.dismiss@1` closes toasts. A call made before its area mounts waits in a queue: if the area mounts within five seconds the toasts show in order, otherwise the call rejects with `TOASTER_MISSING`.

Toast dismissal options mirror what sonner natively supports, keeping the existing defaults:

- `toaster@1`: `duration` (auto-dismiss milliseconds, default 4000), `closeButton` (show close button, default `false`), `swipeDirections` (allowed swipe-to-dismiss directions from `'top' | 'right' | 'bottom' | 'left'`; defaults from `position`, or `[]` to disable swipe dismissal).
- `toast.show@1`: `duration` (per-toast auto-dismiss milliseconds), `closeButton` (per-toast close button toggle), `dismissible` (whether swipe/manual dismissal is enabled for this toast, default `true`).

## Error codes (`part.ui`)

| Code | When |
|---|---|
| `TOASTER_MISSING` | `toast.show@1` waited five seconds and its notification area never mounted |
| `TOASTER_DUPLICATE` | A second `toaster@1` with the same id: it renders nothing and is reported |
| `HIGHLIGHT_FAILED` | Code Block could not load shiki or highlight: the code shows as plain text and the failure is reported |
