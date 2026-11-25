/**
 * The token stylesheet: shadcn theme tokens (light by default, dark through `prefers-color-scheme`
 * or `data-theme="dark"`), the part-plugin-chart variable mapping, the Typeset rules and the part
 * rules. Part rules only read tokens; every `var()` carries the token's light value as fallback.
 */
import { CHART_TOKEN_MAP, ShadcnToken } from './tokens.ts'
import { STYLE_ATTRIBUTE } from './text.ts'

/** `var(--token, <light value>)`. */
function v(token: ShadcnToken): string {
  return `var(--${token}, ${ShadcnToken[token].light})`
}

/** Declarations of every token for one theme. Fixed table size. */
function tokenBlock(theme: 'light' | 'dark'): string {
  return Object.entries(ShadcnToken)
    .map(([name, values]) => `--${name}: ${values[theme]};`)
    .join(' ')
}

/** The part-plugin-chart variables defined from the chart tokens. Fixed size six. */
function chartBlock(): string {
  return Object.entries(CHART_TOKEN_MAP)
    .map(([name, value]) => `--${name}: ${value};`)
    .join(' ')
}

/** Token blocks: light root, dark by preference unless forced light, dark when forced. */
const TOKENS = `:root { ${tokenBlock('light')} ${chartBlock()} }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${tokenBlock('dark')} } }
:root[data-theme="dark"] { ${tokenBlock('dark')} }`

/** Radius shorthands. */
const R = `var(--radius, ${ShadcnToken.radius.light})`

/** Default sans-serif font stack matching shadcn/ui. */
const FONT_SANS =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

/**
 * Rules of the official Typeset stylesheet: descendants of `.typeset` and `.typeset-docs`. Scoped
 * through `:where()` to plain elements and `text@1` so `.pu-*` component parts nested inside
 * `typeset@1` never have their margins, borders, or list markers overridden.
 */
export const typesetStyles = `.typeset { color: ${v('foreground')}; font-family: ${FONT_SANS}; line-height: 1.75; }
.typeset :where(h1:not([data-slot]), h1[data-slot="text"]) { font-size: 2.25rem; line-height: 2.5rem; font-weight: 800; letter-spacing: -0.025em; margin: 0 0 1.5rem; }
.typeset :where(h2:not([data-slot]), h2[data-slot="text"]) { font-size: 1.875rem; line-height: 2.25rem; font-weight: 600; letter-spacing: -0.025em; margin: 2.5rem 0 1rem; padding-bottom: 0.5rem; border-bottom: 1px solid ${v('border')}; }
.typeset :where(h3:not([data-slot]), h3[data-slot="text"]) { font-size: 1.5rem; line-height: 2rem; font-weight: 600; margin: 2rem 0 0.75rem; }
.typeset :where(h4:not([data-slot]), h4[data-slot="text"]) { font-size: 1.25rem; line-height: 1.75rem; font-weight: 600; margin: 1.5rem 0 0.5rem; }
.typeset :where(p:not([data-slot]), p[data-slot="text"]) { margin: 1.5rem 0 0; }
.typeset :where(p:not([data-slot]), p[data-slot="text"]):first-child { margin-top: 0; }
.typeset :where(blockquote:not([data-slot]), blockquote[data-slot="text"]) { margin: 1.5rem 0 0; padding-left: 1.5rem; border-left: 2px solid ${v('border')}; font-style: italic; }
.typeset :where(ul:not([data-slot])) { margin: 1.5rem 0 0; padding-left: 1.5rem; list-style: disc; }
.typeset :where(ol:not([data-slot])) { margin: 1.5rem 0 0; padding-left: 1.5rem; list-style: decimal; }
.typeset :where(li:not([data-slot])) { margin-top: 0.5rem; }
.typeset :where(code:not([data-slot]), code[data-slot="text"]) { background: ${v('muted')}; border-radius: 0.25rem; padding: 0.2rem 0.3rem; font-family: ui-monospace, monospace; font-size: 0.875rem; font-weight: 600; }
.typeset :where(small:not([data-slot]), small[data-slot="text"]) { font-size: 0.875rem; line-height: 1; font-weight: 500; }
.typeset :where([data-variant="lead"]) { font-size: 1.25rem; color: ${v('muted-foreground')}; }
.typeset :where([data-variant="muted"]) { font-size: 0.875rem; color: ${v('muted-foreground')}; }
.typeset :where(table:not([data-slot])) { width: 100%; margin: 1.5rem 0 0; border-collapse: collapse; }
.typeset :where(th:not([data-slot]), td:not([data-slot])) { border: 1px solid ${v('border')}; padding: 0.5rem 1rem; text-align: left; }
.typeset-docs :where(h2:not([data-slot]), h2[data-slot="text"]) { font-size: 1.5rem; line-height: 2rem; }
.typeset-docs :where(h3:not([data-slot]), h3[data-slot="text"]) { font-size: 1.25rem; line-height: 1.75rem; }
.typeset-docs :where(p:not([data-slot]), p[data-slot="text"]) { margin-top: 1rem; }`

/** Base rules: box sizing, sans-serif font stack, focus ring, screen-reader-only text. */
const BASE = `[data-slot] { box-sizing: border-box; font-family: ${FONT_SANS}; }
[data-slot]:focus-visible { outline: 2px solid ${v('ring')}; outline-offset: 2px; }
.pu-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
:where(.pu-text) { color: ${v('foreground')}; margin: 0; }
:where(.pu-text[data-as="h1"]) { font-size: 2.25rem; font-weight: 800; }
:where(.pu-text[data-as="h2"]) { font-size: 1.875rem; font-weight: 600; }
:where(.pu-text[data-as="h3"]) { font-size: 1.5rem; font-weight: 600; }
:where(.pu-text[data-as="h4"]) { font-size: 1.25rem; font-weight: 600; }
:where(.pu-text[data-as="blockquote"]) { padding-left: 1.5rem; border-left: 2px solid ${v('border')}; font-style: italic; }
:where(.pu-text[data-as="small"]) { font-size: 0.875rem; line-height: 1; font-weight: 500; }
:where(.pu-text[data-variant="lead"]) { font-size: 1.25rem; color: ${v('muted-foreground')}; }
:where(.pu-text[data-variant="muted"]) { font-size: 0.875rem; color: ${v('muted-foreground')}; }
:where(.pu-text[data-as="code"]) { background: ${v('muted')}; border-radius: 0.25rem; padding: 0.2rem 0.3rem; font-family: ui-monospace, monospace; }`

/** Buttons and every part drawn with the button variants. */
const BUTTONS = `.pu-button { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; white-space: nowrap; border-radius: calc(${R} - 2px); font-size: 0.875rem; font-weight: 500; border: 1px solid transparent; cursor: pointer; text-decoration: none; height: 2.25rem; padding: 0 1rem; background: ${v('primary')}; color: ${v('primary-foreground')}; }
.pu-button:disabled, .pu-button[aria-disabled="true"] { opacity: 0.5; pointer-events: none; }
.pu-button[data-variant="destructive"] { background: ${v('destructive')}; color: ${v('primary-foreground')}; }
.pu-button[data-variant="outline"] { background: ${v('background')}; color: ${v('foreground')}; border-color: ${v('border')}; box-shadow: 0 1px 2px color-mix(in oklch, ${v('foreground')} 5%, transparent); }
.pu-button[data-variant="secondary"] { background: ${v('secondary')}; color: ${v('secondary-foreground')}; }
.pu-button[data-variant="ghost"] { background: transparent; color: ${v('foreground')}; }
.pu-button[data-variant="ghost"]:hover, .pu-button[data-variant="outline"]:hover { background: ${v('accent')}; color: ${v('accent-foreground')}; }
.pu-button[data-variant="link"] { background: transparent; color: ${v('primary')}; text-decoration: underline; text-underline-offset: 4px; }
.pu-button[data-size="xs"] { height: 1.5rem; padding: 0 0.5rem; font-size: 0.75rem; }
.pu-button[data-size="sm"] { height: 2rem; padding: 0 0.75rem; }
.pu-button[data-size="lg"] { height: 2.5rem; padding: 0 1.5rem; }
.pu-button[data-size^="icon"] { width: 2.25rem; padding: 0; }
.pu-button[data-size="icon-xs"] { width: 1.5rem; height: 1.5rem; }
.pu-button[data-size="icon-sm"] { width: 2rem; height: 2rem; }
.pu-button[data-size="icon-lg"] { width: 2.5rem; height: 2.5rem; }
.pu-button svg { width: 1rem; height: 1rem; flex-shrink: 0; }`

/** Form controls. */
const FORM = `.pu-input, .pu-input-group-input, .pu-sidebar-input, .pu-questionnaire-input, .pu-native-select, .pu-textarea, .pu-input-group-textarea { width: 100%; min-width: 0; border: 1px solid ${v('input')}; border-radius: calc(${R} - 2px); background: transparent; color: ${v('foreground')}; font-size: 0.875rem; padding: 0.25rem 0.75rem; height: 2.25rem; }
.pu-textarea, .pu-input-group-textarea { height: auto; min-height: 4rem; padding: 0.5rem 0.75rem; }
[aria-invalid="true"] { border-color: ${v('destructive')}; }
.pu-native-select-wrapper { position: relative; display: inline-flex; width: 100%; }
.pu-native-select { appearance: none; padding-right: 2rem; }
.pu-native-select[data-size="sm"] { height: 2rem; }
.pu-native-select-icon { position: absolute; right: 0.5rem; top: 50%; width: 1rem; transform: translateY(-50%); pointer-events: none; color: ${v('muted-foreground')}; }
.pu-label, .pu-field-label { font-size: 0.875rem; font-weight: 500; line-height: 1; color: ${v('foreground')}; }
.pu-checkbox { width: 1rem; height: 1rem; border: 1px solid ${v('input')}; border-radius: 4px; background: transparent; display: inline-grid; place-items: center; padding: 0; }
.pu-checkbox[data-state="checked"], .pu-checkbox[data-state="indeterminate"] { background: ${v('primary')}; color: ${v('primary-foreground')}; border-color: ${v('primary')}; }
.pu-checkbox-indicator svg { width: 0.875rem; height: 0.875rem; }
.pu-radio-group-root { display: grid; gap: 0.75rem; }
.pu-radio-group-item { width: 1rem; height: 1rem; border-radius: 9999px; border: 1px solid ${v('input')}; background: transparent; padding: 0; display: inline-grid; place-items: center; }
.pu-radio-group-indicator svg { width: 0.5rem; height: 0.5rem; fill: ${v('primary')}; }
.pu-switch { width: 2rem; height: 1.15rem; border-radius: 9999px; border: 1px solid transparent; background: ${v('input')}; padding: 0; position: relative; display: inline-flex; align-items: center; }
.pu-switch[data-state="checked"] { background: ${v('primary')}; }
.pu-switch[data-size="sm"] { width: 1.5rem; height: 0.875rem; }
.pu-switch-thumb { display: block; width: 1rem; height: 1rem; border-radius: 9999px; background: ${v('background')}; box-shadow: 0 1px 2px color-mix(in oklch, ${v('foreground')} 15%, transparent); transition: transform 150ms; }
.pu-switch[data-size="sm"] .pu-switch-thumb { width: 0.75rem; height: 0.75rem; }
.pu-switch-thumb[data-state="checked"] { transform: translateX(calc(100% - 2px)); }
.pu-slider { position: relative; display: flex; align-items: center; width: 100%; touch-action: none; user-select: none; }
.pu-slider-track { position: relative; height: 0.375rem; width: 100%; overflow: hidden; border-radius: 9999px; background: ${v('muted')}; flex-grow: 1; }
.pu-slider-range { position: absolute; height: 100%; background: ${v('primary')}; }
.pu-slider-thumb { display: block; width: 1rem; height: 1rem; border-radius: 9999px; border: 1px solid ${v('primary')}; background: ${v('background')}; box-shadow: 0 1px 2px color-mix(in oklch, ${v('foreground')} 12%, transparent); }
.pu-toggle, .pu-toggle-group-item { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; border-radius: calc(${R} - 2px); height: 2.25rem; padding: 0 0.5rem; min-width: 2.25rem; font-size: 0.875rem; font-weight: 500; border: 1px solid transparent; background: transparent; color: ${v('foreground')}; }
.pu-toggle[data-state="on"], .pu-toggle-group-item[data-state="on"] { background: ${v('accent')}; color: ${v('accent-foreground')}; }
.pu-toggle[data-variant="outline"], .pu-toggle-group-root[data-variant="outline"] .pu-toggle-group-item { border-color: ${v('input')}; }
.pu-toggle[data-size="sm"], .pu-toggle-group-root[data-size="sm"] .pu-toggle-group-item { height: 2rem; min-width: 2rem; }
.pu-toggle[data-size="lg"], .pu-toggle-group-root[data-size="lg"] .pu-toggle-group-item { height: 2.5rem; min-width: 2.5rem; }
.pu-toggle-group-root { display: inline-flex; width: fit-content; align-items: center; gap: 0.25rem; }
.pu-select-trigger { display: inline-flex; align-items: center; justify-content: space-between; gap: 0.5rem; height: 2.25rem; padding: 0 0.75rem; border: 1px solid ${v('input')}; border-radius: calc(${R} - 2px); background: transparent; color: ${v('foreground')}; font-size: 0.875rem; box-shadow: 0 1px 2px color-mix(in oklch, ${v('foreground')} 5%, transparent); }
.pu-select-trigger[data-placeholder] { color: ${v('muted-foreground')}; }
.pu-select-trigger[data-size="sm"] { height: 2rem; }
.pu-select-icon { width: 1rem; opacity: 0.5; }
.pu-select-content { background: ${v('popover')}; color: ${v('popover-foreground')}; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); min-width: 8rem; z-index: 50; overflow: hidden; }
.pu-select-viewport { padding: 0.25rem; }
.pu-select-item { position: relative; display: flex; align-items: center; padding: 0.375rem 0.5rem 0.375rem 2rem; border-radius: 4px; font-size: 0.875rem; outline: none; cursor: default; }
.pu-select-item[data-highlighted] { background: ${v('accent')}; color: ${v('accent-foreground')}; }
.pu-select-item-indicator { position: absolute; left: 0.5rem; display: inline-flex; width: 1rem; }
.pu-select-label { padding: 0.375rem 0.5rem; font-size: 0.75rem; color: ${v('muted-foreground')}; }
.pu-select-separator { height: 1px; margin: 0.25rem -0.25rem; background: ${v('border')}; }
.pu-field-root { display: flex; flex-direction: column; gap: 0.5rem; }
.pu-field-root[data-orientation="horizontal"] { flex-direction: row; align-items: center; }
.pu-field-title { font-size: 0.875rem; font-weight: 500; line-height: 1.25; color: ${v('foreground')}; }
.pu-field-description { font-size: 0.875rem; color: ${v('muted-foreground')}; margin: 0; }
.pu-field-error { font-size: 0.875rem; color: ${v('destructive')}; }
.pu-field-group { display: flex; flex-direction: column; gap: 1.5rem; }
.pu-field-set { display: flex; flex-direction: column; gap: 1.5rem; border: 0; padding: 0; margin: 0; }
.pu-field-legend { font-weight: 500; margin-bottom: 0.75rem; }
.pu-field-separator { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; min-height: 1.25rem; font-size: 0.875rem; color: ${v('muted-foreground')}; }
.pu-field-separator-line { position: absolute; inset-inline: 0; top: 50%; transform: translateY(-50%); }
.pu-field-separator-content { position: relative; z-index: 1; background: ${v('background')}; padding: 0 0.5rem; }
.pu-input-group-root { display: flex; align-items: center; width: 100%; border: 1px solid ${v('input')}; border-radius: calc(${R} - 2px); }
.pu-input-group-root .pu-input-group-input, .pu-input-group-root .pu-input-group-textarea { border: 0; flex: 1; width: auto; }
.pu-input-group-addon { display: flex; flex-shrink: 0; align-items: center; gap: 0.5rem; padding: 0 0.5rem; white-space: nowrap; color: ${v('muted-foreground')}; font-size: 0.875rem; }
.pu-input-group-text { display: inline-flex; align-items: center; gap: 0.25rem; white-space: nowrap; }
.pu-input-group-addon[data-align="inline-end"] { order: 2; }
.pu-button-group-root { display: inline-flex; width: fit-content; align-items: stretch; }
.pu-button-group-root[data-orientation="vertical"] { flex-direction: column; }
.pu-button-group-root:not([data-orientation="vertical"]) > *:not(:first-child) { border-top-left-radius: 0; border-bottom-left-radius: 0; margin-left: -1px; }
.pu-button-group-root:not([data-orientation="vertical"]) > *:not(:last-child) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.pu-button-group-text { display: inline-flex; align-items: center; height: 2.25rem; padding: 0 1rem; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); background: ${v('muted')}; color: ${v('foreground')}; font-size: 0.875rem; font-weight: 500; }
.pu-input-otp-root { display: flex; align-items: center; gap: 0.5rem; }
.pu-input-otp-group { display: flex; align-items: center; }
.pu-input-otp-slot { position: relative; display: flex; width: 2.25rem; height: 2.25rem; align-items: center; justify-content: center; border: 1px solid ${v('input')}; font-size: 0.875rem; }
.pu-input-otp-slot[data-active="true"] { outline: 2px solid ${v('ring')}; z-index: 1; }
.pu-calendar { padding: 0.75rem; color: ${v('foreground')}; }
.pu-calendar-day-button { width: 2rem; height: 2rem; border: 0; border-radius: calc(${R} - 2px); background: transparent; color: inherit; }
.pu-calendar-selected .pu-calendar-day-button { background: ${v('primary')}; color: ${v('primary-foreground')}; }
.pu-calendar-today .pu-calendar-day-button { background: ${v('accent')}; }
.pu-calendar-outside { color: ${v('muted-foreground')}; }`

/** Overlays: dialogs, sheets, drawers, popovers, tooltips, menus. */
const OVERLAYS = `.pu-dialog-overlay, .pu-alert-dialog-overlay, .pu-sheet-overlay, .pu-drawer-overlay { position: fixed; inset: 0; z-index: 50; background: color-mix(in oklch, ${v('foreground')} 40%, transparent); }
.pu-dialog-content, .pu-alert-dialog-content { position: fixed; left: 50%; top: 50%; z-index: 50; display: grid; gap: 1rem; width: 100%; max-width: calc(100% - 2rem); transform: translate(-50%, -50%); border: 1px solid ${v('border')}; border-radius: ${R}; background: ${v('background')}; color: ${v('foreground')}; padding: 1.5rem; box-shadow: 0 10px 25px color-mix(in oklch, ${v('foreground')} 12%, transparent); }
@media (min-width: 640px) { .pu-dialog-content, .pu-alert-dialog-content { max-width: 32rem; } .pu-alert-dialog-content[data-size="sm"] { max-width: 20rem; } }
.pu-dialog-close-icon, .pu-sheet-close { position: absolute; right: 1rem; top: 1rem; border: 0; background: transparent; color: inherit; opacity: 0.7; }
.pu-dialog-close-icon svg, .pu-sheet-close svg { width: 1rem; height: 1rem; }
.pu-dialog-header, .pu-alert-dialog-header, .pu-sheet-header, .pu-drawer-header { display: flex; flex-direction: column; gap: 0.5rem; }
.pu-dialog-footer, .pu-alert-dialog-footer, .pu-sheet-footer, .pu-drawer-footer { display: flex; flex-direction: column-reverse; gap: 0.5rem; }
@media (min-width: 640px) { .pu-dialog-footer, .pu-alert-dialog-footer { flex-direction: row; justify-content: flex-end; } }
.pu-alert-dialog-footer .pu-alert-dialog-footer { display: contents; }
.pu-dialog-title, .pu-alert-dialog-title, .pu-sheet-title, .pu-drawer-title { font-size: 1.125rem; font-weight: 600; margin: 0; }
.pu-dialog-description, .pu-alert-dialog-description, .pu-sheet-description, .pu-drawer-description { font-size: 0.875rem; color: ${v('muted-foreground')}; margin: 0; }
.pu-sheet-content, .pu-sidebar-root[role="dialog"] { position: fixed; z-index: 50; display: flex; flex-direction: column; gap: 1rem; background: ${v('background')}; color: ${v('foreground')}; padding: 1rem; }
.pu-sheet-content[data-side="right"], .pu-sidebar-root[data-side="right"][role="dialog"] { inset: 0 0 0 auto; width: 75%; max-width: 24rem; border-left: 1px solid ${v('border')}; }
.pu-sheet-content[data-side="left"], .pu-sidebar-root[data-side="left"][role="dialog"] { inset: 0 auto 0 0; width: 75%; max-width: 24rem; border-right: 1px solid ${v('border')}; }
.pu-sheet-content[data-side="top"] { inset: 0 0 auto 0; border-bottom: 1px solid ${v('border')}; }
.pu-sheet-content[data-side="bottom"] { inset: auto 0 0 0; border-top: 1px solid ${v('border')}; }
.pu-drawer-content { position: fixed; inset: auto 0 0 0; z-index: 50; display: flex; flex-direction: column; max-height: 80vh; border-top: 1px solid ${v('border')}; border-radius: ${R} ${R} 0 0; background: ${v('background')}; color: ${v('foreground')}; }
.pu-drawer-handle { width: 6.25rem; height: 0.5rem; margin: 1rem auto 0; border-radius: 9999px; background: ${v('muted')}; }
.pu-popover-content, .pu-hover-card-content, .pu-dropdown-menu-content, .pu-context-menu-content, .pu-menubar-content, .pu-dropdown-menu-sub-content, .pu-context-menu-sub-content, .pu-menubar-sub-content { z-index: 50; min-width: 8rem; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); background: ${v('popover')}; color: ${v('popover-foreground')}; padding: 0.25rem; box-shadow: 0 4px 12px color-mix(in oklch, ${v('foreground')} 10%, transparent); }
.pu-hover-card-trigger { color: ${v('foreground')}; font-size: 0.875rem; font-weight: 500; text-decoration: underline; text-underline-offset: 4px; }
.pu-popover-content, .pu-hover-card-content { width: 18rem; padding: 1rem; }
.pu-tooltip-content { z-index: 50; border-radius: calc(${R} - 2px); background: ${v('primary')}; color: ${v('primary-foreground')}; padding: 0.375rem 0.75rem; font-size: 0.75rem; }
.pu-tooltip-arrow { fill: ${v('primary')}; }
[data-slot$="-item"][role^="menuitem"], [data-slot$="-sub-trigger"] { position: relative; display: flex; align-items: center; gap: 0.5rem; padding: 0.375rem 0.5rem; border-radius: 4px; font-size: 0.875rem; outline: none; cursor: default; user-select: none; }
[role^="menuitem"][data-slot$="-checkbox-item"], [role^="menuitem"][data-slot$="-radio-item"] { padding-left: 2rem; }
[role^="menuitem"][data-highlighted], [data-slot$="-sub-trigger"][data-state="open"] { background: ${v('accent')}; color: ${v('accent-foreground')}; }
[role^="menuitem"][data-variant="destructive"] { color: ${v('destructive')}; }
[role^="menuitem"][data-inset="true"], [data-slot$="-label"][data-inset="true"] { padding-left: 2rem; }
.pu-menu-indicator { position: absolute; left: 0.5rem; display: inline-flex; width: 1rem; }
.pu-menu-indicator svg { width: 1rem; height: 1rem; }
.pu-menu-chevron { margin-left: auto; width: 1rem; }
.pu-dropdown-menu-label, .pu-context-menu-label, .pu-menubar-label { padding: 0.375rem 0.5rem; font-size: 0.875rem; font-weight: 500; }
.pu-dropdown-menu-separator, .pu-context-menu-separator, .pu-menubar-separator, .pu-command-separator { height: 1px; margin: 0.25rem -0.25rem; background: ${v('border')}; }
.pu-dropdown-menu-shortcut, .pu-context-menu-shortcut, .pu-menubar-shortcut, .pu-command-shortcut { margin-left: auto; font-size: 0.75rem; letter-spacing: 0.1em; color: ${v('muted-foreground')}; }
.pu-menubar-root { display: flex; width: fit-content; height: 2.25rem; align-items: center; gap: 0.25rem; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); background: ${v('background')}; padding: 0.25rem; }
.pu-menubar-trigger { display: flex; align-items: center; padding: 0.25rem 0.5rem; border: 0; border-radius: 4px; background: transparent; color: inherit; font-size: 0.875rem; font-weight: 500; }
.pu-menubar-trigger[data-state="open"] { background: ${v('accent')}; }
.pu-command-root { display: flex; flex-direction: column; overflow: hidden; border-radius: calc(${R} - 2px); background: ${v('popover')}; color: ${v('popover-foreground')}; }
.pu-command-input-wrapper { display: flex; align-items: center; gap: 0.5rem; height: 2.25rem; padding: 0 0.75rem; border-bottom: 1px solid ${v('border')}; }
.pu-command-input-icon { width: 1rem; opacity: 0.5; }
.pu-command-input { flex: 1; height: 2.5rem; border: 0; background: transparent; color: inherit; outline: none; font-size: 0.875rem; }
.pu-command-list { max-height: 300px; overflow-y: auto; padding: 0.25rem; }
.pu-command-empty { padding: 1.5rem 0; text-align: center; font-size: 0.875rem; }
.pu-command-item { display: flex; align-items: center; gap: 0.5rem; padding: 0.375rem 0.5rem; border-radius: 4px; font-size: 0.875rem; cursor: default; }
.pu-command-item[data-selected="true"] { background: ${v('accent')}; color: ${v('accent-foreground')}; }
[cmdk-group-heading] { padding: 0.375rem 0.5rem; font-size: 0.75rem; font-weight: 500; color: ${v('muted-foreground')}; }`

/** Display, disclosure and navigation parts. */
const DISPLAY = `.pu-separator { flex-shrink: 0; background: ${v('border')}; }
.pu-separator[data-orientation="horizontal"] { height: 1px; width: 100%; }
.pu-separator[data-orientation="vertical"] { width: 1px; height: 100%; align-self: stretch; }
.pu-badge { display: inline-flex; align-items: center; gap: 0.25rem; width: fit-content; border-radius: 9999px; border: 1px solid transparent; padding: 0.125rem 0.5rem; font-size: 0.75rem; line-height: 1.25; font-weight: 500; background: ${v('primary')}; color: ${v('primary-foreground')}; }
.pu-badge[data-variant="secondary"] { background: ${v('secondary')}; color: ${v('secondary-foreground')}; }
.pu-badge[data-variant="destructive"] { background: ${v('destructive')}; color: ${v('primary-foreground')}; }
.pu-badge[data-variant="outline"] { background: transparent; color: ${v('foreground')}; border-color: ${v('border')}; }
.pu-badge svg { width: 0.75rem; height: 0.75rem; }
.pu-alert-root { position: relative; display: grid; gap: 0.25rem; width: 100%; border: 1px solid ${v('border')}; border-radius: ${R}; padding: 0.75rem 1rem; background: ${v('card')}; color: ${v('card-foreground')}; font-size: 0.875rem; }
.pu-alert-root:has(> .pu-alert-icon) { grid-template-columns: 1rem 1fr; column-gap: 0.75rem; }
.pu-alert-icon { width: 1rem; height: 1rem; margin-top: 0.125rem; grid-row: 1 / span 2; }
.pu-alert-root:has(> .pu-alert-icon) > .pu-alert-title, .pu-alert-root:has(> .pu-alert-icon) > .pu-alert-description { grid-column: 2; }
.pu-alert-root[data-variant="destructive"] { color: ${v('destructive')}; }
.pu-alert-title { font-weight: 500; } .pu-alert-description { color: ${v('muted-foreground')}; }
.pu-card-root { display: flex; flex-direction: column; gap: 1.5rem; border: 1px solid ${v('border')}; border-radius: calc(${R} + 4px); background: ${v('card')}; color: ${v('card-foreground')}; padding: 1.5rem 0; box-shadow: 0 1px 3px color-mix(in oklch, ${v('foreground')} 6%, transparent); }
.pu-card-root[data-size="sm"] { gap: 1rem; padding: 1rem 0; }
.pu-card-header, .pu-card-content, .pu-card-footer { padding: 0 1.5rem; }
.pu-card-header { display: grid; gap: 0.375rem; }
.pu-card-header:has(> .pu-card-action) { grid-template-columns: 1fr auto; align-items: start; }
.pu-card-action { grid-column: 2; grid-row: 1 / span 2; justify-self: end; }
.pu-card-title { font-weight: 600; line-height: 1; }
.pu-card-description { font-size: 0.875rem; color: ${v('muted-foreground')}; }
.pu-card-footer { display: flex; align-items: center; gap: 0.5rem; }
.pu-avatar-root { position: relative; display: flex; width: 2rem; height: 2rem; flex-shrink: 0; overflow: hidden; border-radius: 9999px; }
.pu-avatar-root[data-size="sm"] { width: 1.5rem; height: 1.5rem; } .pu-avatar-root[data-size="lg"] { width: 2.5rem; height: 2.5rem; }
.pu-avatar-image { width: 100%; height: 100%; object-fit: cover; }
.pu-avatar-fallback { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; background: ${v('muted')}; font-size: 0.75rem; }
.pu-kbd { display: inline-flex; align-items: center; justify-content: center; gap: 0.25rem; min-width: 1.25rem; height: 1.25rem; padding: 0 0.25rem; border-radius: 4px; background: ${v('muted')}; color: ${v('muted-foreground')}; font-family: inherit; font-size: 0.75rem; font-weight: 500; }
.pu-kbd-group { display: inline-flex; align-items: center; gap: 0.25rem; }
.pu-table-container { position: relative; width: 100%; overflow-x: auto; }
.pu-table-root { width: 100%; caption-side: bottom; border-collapse: collapse; font-size: 0.875rem; }
.pu-table-row { border-bottom: 1px solid ${v('border')}; }
.pu-table-row[data-state="selected"] { background: ${v('muted')}; }
.pu-table-head { height: 2.5rem; padding: 0 0.5rem; text-align: left; font-weight: 500; color: ${v('foreground')}; }
.pu-table-cell { padding: 0.5rem; }
.pu-table-caption { margin-top: 1rem; font-size: 0.875rem; color: ${v('muted-foreground')}; }
.pu-skeleton { border-radius: calc(${R} - 2px); background: ${v('accent')}; animation: pu-pulse 2s ease-in-out infinite; }
.pu-skeleton[data-shape="circle"] { border-radius: 9999px; }
@keyframes pu-pulse { 50% { opacity: 0.5; } }
.pu-spinner svg { width: 1rem; height: 1rem; animation: pu-spin 1s linear infinite; }
.pu-spinner[data-size="sm"] svg { width: 0.75rem; height: 0.75rem; } .pu-spinner[data-size="lg"] svg { width: 1.5rem; height: 1.5rem; }
@keyframes pu-spin { to { transform: rotate(360deg); } }
.pu-progress { position: relative; height: 0.5rem; width: 100%; overflow: hidden; border-radius: 9999px; background: color-mix(in oklch, ${v('primary')} 20%, transparent); }
.pu-progress-indicator { height: 100%; width: 100%; background: ${v('primary')}; transition: transform 200ms; }
.pu-accordion-item { border-bottom: 1px solid ${v('border')}; }
.pu-accordion-header { margin: 0; display: flex; }
.pu-accordion-trigger { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 0; border: 0; background: transparent; color: inherit; font-size: 0.875rem; font-weight: 500; text-align: left; }
.pu-accordion-trigger[data-state="open"] .pu-accordion-chevron { transform: rotate(180deg); }
.pu-accordion-chevron { width: 1rem; transition: transform 200ms; color: ${v('muted-foreground')}; }
.pu-accordion-content { overflow: hidden; font-size: 0.875rem; }
.pu-accordion-content-inner { padding-bottom: 1rem; }
.pu-tabs-root { display: flex; flex-direction: column; gap: 0.5rem; }
.pu-tabs-list { display: inline-flex; width: fit-content; align-items: center; border-radius: ${R}; background: ${v('muted')}; color: ${v('muted-foreground')}; padding: 3px; }
.pu-tabs-list[data-variant="line"] { background: transparent; border-bottom: 1px solid ${v('border')}; border-radius: 0; }
.pu-tabs-trigger { display: inline-flex; flex: 1; align-items: center; justify-content: center; gap: 0.375rem; padding: 0.25rem 0.5rem; border: 1px solid transparent; border-radius: calc(${R} - 2px); background: transparent; color: inherit; font-size: 0.875rem; font-weight: 500; }
.pu-tabs-trigger[data-state="active"] { background: ${v('background')}; color: ${v('foreground')}; box-shadow: 0 1px 2px color-mix(in oklch, ${v('foreground')} 8%, transparent); }
.pu-tabs-list[data-variant="line"] .pu-tabs-trigger[data-state="active"] { background: transparent; box-shadow: none; border-bottom-color: ${v('foreground')}; }
.pu-breadcrumb-list { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; list-style: none; margin: 0; padding: 0; font-size: 0.875rem; color: ${v('muted-foreground')}; }
.pu-breadcrumb-item { display: inline-flex; align-items: center; gap: 0.375rem; list-style: none; }
.pu-breadcrumb-link { color: inherit; text-decoration: none; } .pu-breadcrumb-link:hover { color: ${v('foreground')}; }
.pu-breadcrumb-page { color: ${v('foreground')}; font-weight: 400; }
.pu-breadcrumb-separator, .pu-breadcrumb-ellipsis, .pu-pagination-ellipsis { display: inline-flex; align-items: center; justify-content: center; list-style: none; }
.pu-breadcrumb-separator svg, .pu-breadcrumb-ellipsis svg, .pu-pagination-ellipsis svg { width: 0.875rem; height: 0.875rem; }
.pu-pagination-root { display: flex; justify-content: center; width: 100%; }
.pu-pagination-content { display: flex; align-items: center; gap: 0.25rem; list-style: none; margin: 0; padding: 0; }
.pu-navigation-menu-root { position: relative; display: flex; max-width: max-content; flex: 1; align-items: center; justify-content: center; }
.pu-navigation-menu-list { display: flex; flex: 1; list-style: none; align-items: center; justify-content: center; gap: 0.25rem; margin: 0; padding: 0; }
.pu-navigation-menu-trigger { display: inline-flex; height: 2.25rem; align-items: center; gap: 0.25rem; padding: 0 1rem; border: 0; border-radius: calc(${R} - 2px); background: ${v('background')}; color: inherit; font-size: 0.875rem; font-weight: 500; }
.pu-navigation-menu-chevron { width: 0.75rem; transition: transform 300ms; }
.pu-navigation-menu-trigger[data-state="open"] .pu-navigation-menu-chevron { transform: rotate(180deg); }
.pu-navigation-menu-content { padding: 0.5rem; }
.pu-navigation-menu-link { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.5rem; border-radius: 4px; color: inherit; text-decoration: none; font-size: 0.875rem; }
.pu-navigation-menu-link[data-active] { background: ${v('accent')}; }
.pu-navigation-menu-viewport-position { position: absolute; left: 0; top: 100%; display: flex; justify-content: center; }
.pu-navigation-menu-viewport { position: relative; margin-top: 0.375rem; overflow: hidden; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); background: ${v('popover')}; color: ${v('popover-foreground')}; width: var(--radix-navigation-menu-viewport-width); height: var(--radix-navigation-menu-viewport-height); }
.pu-item-root { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; border: 1px solid transparent; border-radius: calc(${R} - 2px); padding: 1rem; color: inherit; text-decoration: none; font-size: 0.875rem; }
.pu-item-media:empty { display: none; }
.pu-item-root[data-variant="outline"] { border-color: ${v('border')}; } .pu-item-root[data-variant="muted"] { background: ${v('muted')}; }
.pu-item-root[data-size="sm"] { padding: 0.75rem 1rem; gap: 0.625rem; } .pu-item-root[data-size="xs"] { padding: 0.5rem; gap: 0.5rem; }
.pu-item-content { display: flex; flex: 1; flex-direction: column; gap: 0.25rem; }
.pu-item-title { font-weight: 500; } .pu-item-description { color: ${v('muted-foreground')}; }
.pu-item-actions { display: flex; align-items: center; gap: 0.5rem; }
.pu-item-group { display: flex; flex-direction: column; }
.pu-empty-root { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5rem; padding: 3rem 1.5rem; border: 1px dashed ${v('border')}; border-radius: ${R}; text-align: center; }
.pu-empty-header { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; max-width: 24rem; }
.pu-empty-media[data-variant="icon"] { display: flex; width: 2.5rem; height: 2.5rem; align-items: center; justify-content: center; border-radius: ${R}; background: ${v('muted')}; }
.pu-empty-title { font-size: 1.125rem; font-weight: 500; } .pu-empty-description { font-size: 0.875rem; color: ${v('muted-foreground')}; }
.pu-attachment-root { position: relative; display: flex; align-items: center; gap: 0.75rem; border: 1px solid ${v('border')}; border-radius: ${R}; padding: 0.5rem; font-size: 0.875rem; }
.pu-attachment-root[data-orientation="vertical"] { flex-direction: column; align-items: stretch; }
.pu-attachment-root[data-state="error"] { border-color: ${v('destructive')}; }
.pu-attachment-media { display: flex; width: 2.5rem; height: 2.5rem; align-items: center; justify-content: center; overflow: hidden; border-radius: calc(${R} - 2px); background: ${v('muted')}; }
.pu-attachment-media img { width: 100%; height: 100%; object-fit: cover; }
.pu-attachment-content { display: flex; min-width: 0; flex: 1; flex-direction: column; }
.pu-attachment-description { color: ${v('muted-foreground')}; font-size: 0.75rem; }
.pu-attachment-trigger { position: absolute; inset: 0; border: 0; background: transparent; }
.pu-attachment-group { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.pu-aspect-ratio { position: relative; width: 100%; }
.pu-carousel-root { position: relative; }
.pu-carousel-viewport { overflow: hidden; }
.pu-carousel-content { display: flex; }
.pu-carousel-content[data-orientation="vertical"] { flex-direction: column; }
.pu-carousel-item { min-width: 0; flex-shrink: 0; flex-grow: 0; }
.pu-code-block-root { overflow: hidden; border: 1px solid ${v('border')}; border-radius: ${R}; background: ${v('card')}; color: ${v('card-foreground')}; font-size: 0.875rem; }
.pu-code-block-root[data-variant="destructive"] { border-color: ${v('destructive')}; }
.pu-code-block-header, .pu-code-block-footer { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; padding: 0.375rem 0.75rem; border-bottom: 1px solid ${v('border')}; color: ${v('muted-foreground')}; }
.pu-code-block-footer { border-top: 1px solid ${v('border')}; border-bottom: 0; }
.pu-code-block-actions { display: flex; gap: 0.25rem; }
.pu-code-block-content { margin: 0; overflow-x: auto; padding: 0.75rem 0; font-family: ui-monospace, monospace; }
.pu-code-block-content code { display: grid; }
.pu-code-block-line { padding: 0 1rem; white-space: pre; min-height: 1.25rem; }
.pu-code-block-line[data-variant="added"] { background: color-mix(in oklch, ${v('chart-2')} 15%, transparent); }
.pu-code-block-line[data-variant="removed"] { background: color-mix(in oklch, ${v('destructive')} 15%, transparent); }
.pu-code-block-line[data-variant="highlighted"] { background: ${v('muted')}; }`

/** Layout, feedback and conversation parts. */
const LAYOUT = `.pu-scroll-area { position: relative; overflow: hidden; }
.pu-scroll-area-viewport { width: 100%; height: 100%; border-radius: inherit; scrollbar-width: none; }
.pu-scroll-area-viewport::-webkit-scrollbar { width: 0; height: 0; display: none; }
.pu-scroll-area-scrollbar { display: flex; touch-action: none; user-select: none; padding: 1px; transition: opacity 150ms; }
.pu-scroll-area-scrollbar[data-orientation="vertical"] { width: 0.625rem; height: 100%; border-left: 1px solid transparent; }
.pu-scroll-area-scrollbar[data-orientation="horizontal"] { height: 0.625rem; flex-direction: column; border-top: 1px solid transparent; }
[data-part-region] > .pu-scroll-area { height: 100%; }
[data-part-region] > .pu-scroll-area > .pu-scroll-area-viewport { height: 100%; }
.pu-scroll-area-thumb { position: relative; flex: 1; border-radius: 9999px; background: ${v('border')}; }
.pu-resizable-panel-group { display: flex; width: 100%; height: 100%; }
.pu-resizable-panel-group[data-panel-group-direction="vertical"] { flex-direction: column; }
.pu-resizable-handle { position: relative; display: flex; width: 1px; align-items: center; justify-content: center; background: ${v('border')}; }
.pu-resizable-panel-group[data-panel-group-direction="vertical"] > .pu-resizable-handle { width: 100%; height: 1px; }
.pu-resizable-grip { z-index: 10; display: flex; width: 0.75rem; height: 1rem; align-items: center; justify-content: center; border: 1px solid ${v('border')}; border-radius: 2px; background: ${v('border')}; }
.pu-sidebar-provider { display: flex; min-height: 100%; width: 100%; }
.pu-sidebar-root { width: 16rem; flex-shrink: 0; background: ${v('sidebar')}; color: ${v('sidebar-foreground')}; border-right: 1px solid ${v('sidebar-border')}; transition: width 200ms; }
.pu-sidebar-root[data-side="right"] { border-right: 0; border-left: 1px solid ${v('sidebar-border')}; order: 2; }
.pu-sidebar-root[data-collapsible="offcanvas"] { width: 0; overflow: hidden; border: 0; }
.pu-sidebar-root[data-collapsible="icon"] { width: 3rem; }
.pu-sidebar-root[data-variant="floating"], .pu-sidebar-root[data-variant="inset"] { border: 0; padding: 0.5rem; }
.pu-sidebar-inner { display: flex; height: 100%; flex-direction: column; }
.pu-sidebar-header, .pu-sidebar-footer { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.5rem; }
.pu-sidebar-content { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 0.5rem; overflow: auto; }
.pu-sidebar-group { position: relative; display: flex; width: 100%; flex-direction: column; padding: 0.5rem; }
.pu-sidebar-group-label { display: flex; height: 2rem; align-items: center; padding: 0 0.5rem; font-size: 0.75rem; font-weight: 500; color: ${v('sidebar-foreground')}; opacity: 0.7; }
.pu-sidebar-menu { display: flex; flex-direction: column; gap: 0.25rem; list-style: none; margin: 0; padding: 0; }
.pu-sidebar-menu-item { position: relative; }
.pu-sidebar-menu-button { display: flex; width: 100%; align-items: center; gap: 0.5rem; overflow: hidden; border: 0; border-radius: calc(${R} - 2px); background: transparent; color: inherit; padding: 0.5rem; text-align: left; font-size: 0.875rem; text-decoration: none; height: 2rem; }
.pu-sidebar-menu-button:hover, .pu-sidebar-menu-button[data-active="true"] { background: ${v('sidebar-accent')}; color: ${v('sidebar-accent-foreground')}; }
.pu-sidebar-menu-button[data-variant="outline"] { box-shadow: 0 0 0 1px ${v('sidebar-border')}; }
.pu-sidebar-menu-button[data-size="sm"] { height: 1.75rem; font-size: 0.75rem; } .pu-sidebar-menu-button[data-size="lg"] { height: 3rem; }
.pu-sidebar-menu-button svg { width: 1rem; height: 1rem; flex-shrink: 0; }
.pu-sidebar-menu-action, .pu-sidebar-group-action { position: absolute; right: 0.25rem; top: 0.375rem; display: flex; width: 1.25rem; height: 1.25rem; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: transparent; color: inherit; padding: 0; }
.pu-sidebar-menu-item:not(:hover) > .pu-sidebar-menu-action[data-show-on-hover="true"] { opacity: 0; }
.pu-sidebar-menu-badge { position: absolute; right: 0.25rem; top: 0.375rem; font-size: 0.75rem; font-weight: 500; }
.pu-sidebar-menu-sub { display: flex; flex-direction: column; gap: 0.25rem; list-style: none; margin: 0 0 0 0.875rem; padding: 0.125rem 0 0.125rem 0.625rem; border-left: 1px solid ${v('sidebar-border')}; }
.pu-sidebar-menu-sub-button { display: flex; height: 1.75rem; align-items: center; gap: 0.5rem; padding: 0 0.5rem; border-radius: calc(${R} - 2px); color: inherit; text-decoration: none; font-size: 0.875rem; }
.pu-sidebar-menu-sub-button[data-size="sm"] { font-size: 0.75rem; }
.pu-sidebar-menu-sub-button[data-active="true"] { background: ${v('sidebar-accent')}; }
.pu-sidebar-menu-skeleton { display: flex; height: 2rem; align-items: center; gap: 0.5rem; padding: 0 0.5rem; }
.pu-sidebar-inset { position: relative; display: flex; flex: 1; flex-direction: column; background: ${v('background')}; }
.pu-sidebar-trigger { display: inline-flex; width: 1.75rem; height: 1.75rem; align-items: center; justify-content: center; border: 0; border-radius: calc(${R} - 2px); background: transparent; color: inherit; padding: 0; }
.pu-sidebar-trigger svg { width: 1rem; height: 1rem; }
.pu-sidebar-rail { position: absolute; top: 0; bottom: 0; width: 1rem; border: 0; background: transparent; }
.pu-sidebar-separator { margin: 0 0.5rem; width: auto; }
.pu-toaster { font-family: inherit; }
.pu-bubble-root { display: flex; flex-direction: column; width: fit-content; max-width: 80%; gap: 0.25rem; }
.pu-bubble-root[data-align="end"] { align-self: flex-end; align-items: flex-end; }
.pu-bubble-content { border-radius: calc(${R} + 4px); padding: 0.5rem 0.75rem; font-size: 0.875rem; background: ${v('primary')}; color: ${v('primary-foreground')}; }
.pu-bubble-root[data-variant="secondary"] .pu-bubble-content { background: ${v('secondary')}; color: ${v('secondary-foreground')}; }
.pu-bubble-root[data-variant="muted"] .pu-bubble-content, .pu-bubble-root[data-variant="tinted"] .pu-bubble-content { background: ${v('muted')}; color: ${v('foreground')}; }
.pu-bubble-root[data-variant="outline"] .pu-bubble-content { background: transparent; color: ${v('foreground')}; border: 1px solid ${v('border')}; }
.pu-bubble-root[data-variant="ghost"] .pu-bubble-content { background: transparent; color: ${v('foreground')}; }
.pu-bubble-root[data-variant="destructive"] .pu-bubble-content { background: ${v('destructive')}; color: ${v('primary-foreground')}; }
.pu-bubble-reactions { display: flex; gap: 0.25rem; font-size: 0.75rem; }
.pu-bubble-group { display: flex; flex-direction: column; gap: 0.25rem; }
.pu-marker-root { display: flex; align-items: center; gap: 0.5rem; font-size: 0.75rem; color: ${v('muted-foreground')}; }
.pu-marker-root[data-variant="border"] { border: 1px solid ${v('border')}; border-radius: 9999px; padding: 0.25rem 0.75rem; width: fit-content; }
.pu-marker-root[data-variant="separator"]::before, .pu-marker-root[data-variant="separator"]::after { content: ""; flex: 1; height: 1px; background: ${v('border')}; }
.pu-marker-icon, .pu-trace-icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.pu-marker-icon svg, .pu-trace-icon svg { width: 0.875rem; height: 0.875rem; }
.pu-message-root { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 0.75rem; row-gap: 0.25rem; align-items: start; }
.pu-message-root[data-align="end"] { grid-template-columns: minmax(0, 1fr) auto; }
.pu-message-avatar { grid-column: 1; grid-row: 1 / span 3; display: flex; width: 2rem; height: 2rem; flex-shrink: 0; align-items: center; justify-content: center; overflow: hidden; border-radius: 9999px; background: ${v('muted')}; font-size: 0.75rem; }
.pu-message-root[data-align="end"] > .pu-message-avatar { grid-column: 2; }
.pu-message-avatar img { width: 100%; height: 100%; object-fit: cover; }
.pu-message-content { grid-column: 2; display: flex; min-width: 0; flex-direction: column; gap: 0.5rem; font-size: 0.875rem; }
.pu-message-header, .pu-message-footer { grid-column: 2; font-size: 0.75rem; color: ${v('muted-foreground')}; }
.pu-message-root[data-align="end"] > .pu-message-header, .pu-message-root[data-align="end"] > .pu-message-content, .pu-message-root[data-align="end"] > .pu-message-footer { grid-column: 1; justify-self: end; }
.pu-message-group { display: flex; flex-direction: column; gap: 1rem; }
.pu-message-scroller-root { position: relative; display: flex; min-height: 0; flex-direction: column; height: 100%; }
.pu-message-scroller-content { display: flex; flex-direction: column; gap: 1rem; padding: 1rem; }
.pu-message-scroller-button { position: absolute; bottom: 1rem; left: 50%; transform: translateX(-50%); display: inline-flex; width: 2rem; height: 2rem; align-items: center; justify-content: center; border: 1px solid ${v('border')}; border-radius: 9999px; background: ${v('background')}; color: ${v('foreground')}; }
.pu-message-scroller-button[hidden] { display: none; }
.pu-questionnaire-root { display: flex; flex-direction: column; gap: 1rem; }
.pu-questionnaire-item { display: flex; flex-direction: column; gap: 0.75rem; }
.pu-questionnaire-item[hidden] { display: none; }
.pu-questionnaire-title { font-size: 1rem; font-weight: 500; margin: 0; }
.pu-questionnaire-description { font-size: 0.875rem; color: ${v('muted-foreground')}; margin: 0; }
.pu-questionnaire-choices { display: grid; gap: 0.5rem; }
.pu-questionnaire-choice { display: flex; flex-direction: column; align-items: flex-start; gap: 0.125rem; border: 1px solid ${v('border')}; border-radius: calc(${R} - 2px); background: transparent; color: inherit; padding: 0.5rem 0.75rem; text-align: left; font-size: 0.875rem; }
.pu-questionnaire-choice[data-state="on"] { border-color: ${v('primary')}; background: ${v('accent')}; }
.pu-questionnaire-choice-description { font-size: 0.75rem; color: ${v('muted-foreground')}; }
.pu-questionnaire-error { font-size: 0.875rem; color: ${v('destructive')}; }
.pu-questionnaire-progress { height: 0.25rem; overflow: hidden; border-radius: 9999px; background: ${v('muted')}; }
.pu-questionnaire-progress-indicator { height: 100%; background: ${v('primary')}; }
.pu-questionnaire-actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
.pu-trace-root { display: flex; flex-direction: column; gap: 0.5rem; }
.pu-trace-line { display: grid; grid-template-columns: auto 1fr; column-gap: 0.5rem; font-size: 0.875rem; }
.pu-trace-line[data-status="error"] { color: ${v('destructive')}; }
.pu-trace-line[data-status="pending"] { color: ${v('muted-foreground')}; }
.pu-trace-description { grid-column: 2; font-size: 0.75rem; color: ${v('muted-foreground')}; }
.pu-trace-collapsible { grid-column: 2; }
.pu-trace-collapsible-trigger { border: 0; background: transparent; color: ${v('muted-foreground')}; padding: 0; font-size: 0.75rem; }`

/** Dark-mode surface and contrast parity rules (explicit dark attribute or system preference). */
function darkRules(scope: string): string {
  return [
    `${scope} .pu-switch-thumb[data-state="unchecked"] { background: ${v('foreground')}; }`,
    `${scope} .pu-switch-thumb[data-state="checked"] { background: ${v('primary-foreground')}; }`,
    `${scope} .pu-input, ${scope} .pu-textarea, ${scope} .pu-native-select, ${scope} .pu-select-trigger, ${scope} .pu-checkbox:not([data-state="checked"]):not([data-state="indeterminate"]), ${scope} .pu-radio-group-item, ${scope} .pu-button[data-variant="outline"] { background: color-mix(in oklch, ${v('input')} 30%, transparent); }`,
    `${scope} .pu-tabs-trigger[data-state="active"] { background: color-mix(in oklch, ${v('input')} 30%, transparent); border-color: ${v('input')}; }`,
    `${scope} .pu-tabs-list[data-variant="line"] .pu-tabs-trigger[data-state="active"] { background: transparent; border-color: transparent; border-bottom-color: ${v('foreground')}; }`,
    `${scope} .pu-dialog-overlay, ${scope} .pu-alert-dialog-overlay, ${scope} .pu-sheet-overlay, ${scope} .pu-drawer-overlay { background: color-mix(in oklch, ${v('background')} 75%, transparent); }`,
    `${scope} .pu-button[data-variant="destructive"], ${scope} .pu-badge[data-variant="destructive"], ${scope} .pu-bubble-root[data-variant="destructive"] .pu-bubble-content { color: ${v('foreground')}; }`
  ].join('\n')
}

/** Dark-mode overrides matching `:root[data-theme="dark"]` and `prefers-color-scheme: dark`. */
const DARK = `${darkRules(':root[data-theme="dark"]')}
@media (prefers-color-scheme: dark) {
${darkRules(':root:not([data-theme="light"])')}
}`

/** The whole stylesheet: tokens, base, Typeset, part rules and dark-mode parity rules. */
export const shadcnStyles = [
  TOKENS,
  BASE,
  typesetStyles,
  BUTTONS,
  FORM,
  OVERLAYS,
  DISPLAY,
  LAYOUT,
  DARK
].join('\n')

/** One injected stylesheet in a document and the number of plugin generations using it. */
type IInjected = { readonly element: HTMLStyleElement; count: number }

/** Injected stylesheets per document; a document holds at most one. */
const INJECTED = new WeakMap<Document, IInjected>()

/** One idempotent lease returned by `injectStyles`. */
class StyleLease {
  /** Target document holding the injected style element. */
  readonly #document: Document
  /** Whether this lease has already been released. */
  #released = false

  /** Captures the target document. */
  constructor(document: Document) {
    this.#document = document
  }

  /** Releases this lease at most once. */
  release(): void {
    if (this.#released) return
    this.#released = true
    releaseStyles(this.#document)
  }
}

/**
 * Injects the stylesheet into a document once (`<style data-part-ui-styles>`) and counts users;
 * returns an idempotent release that removes the element when the last user goes.
 */
export function injectStyles(document: Document): () => void {
  /** Existing injection. */
  let injected = INJECTED.get(document)
  if (injected === undefined) {
    /** Style element of the document. */
    const element = document.createElement('style')
    element.setAttribute(STYLE_ATTRIBUTE, '')
    element.textContent = shadcnStyles
    document.head.append(element)
    injected = { element, count: 0 }
    INJECTED.set(document, injected)
  }
  injected.count += 1
  /** Idempotent release handle for this caller. */
  const lease = new StyleLease(document)
  return () => lease.release()
}

/** Uncounts one user; the last one removes the element. */
function releaseStyles(document: Document): void {
  /** Existing injection. */
  const injected = INJECTED.get(document)
  if (injected === undefined) return
  injected.count -= 1
  if (injected.count > 0) return
  injected.element.remove()
  INJECTED.delete(document)
}

/** The document of the running host, when there is one (browsers); undefined in other runtimes. */
export function styleTarget(): Document | undefined {
  return typeof document === 'undefined' ? undefined : document
}
