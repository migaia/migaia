/**
 * Runtime `theme` Feature (`framework/browser/theme.ts`, Browser R4): Manages named theme
 * definitions, sets `document.documentElement.dataset.theme`, and maintains exactly ONE `<style
 * data-partom-theme-id="partom-theme">` element updated in place without ever injecting duplicate
 * stylesheets.
 */
import { useSyncExternalStore } from 'react'

/** Theme definition: either raw CSS text or a map of CSS custom property tokens. */
export type IThemeDefinition = string | Readonly<Record<string, string>>

/** Default `data-partom-theme-id` attribute value identifying the managed stylesheet. */
export const DEFAULT_THEME_STYLE_ID = 'partom-theme'

/** Converts a token map into a `:root[data-theme="<name>"]` CSS rule block. */
function tokensToCss(name: string, tokens: Readonly<Record<string, string>>): string {
  /** CSS property declarations for the theme block. */
  const decls: string[] = []
  for (const [key, value] of Object.entries(tokens)) {
    const prop = key.startsWith('--') ? key : `--${key}`
    decls.push(`  ${prop}: ${value};`)
  }
  return `:root[data-theme="${name}"] {\n${decls.join('\n')}\n}`
}

/** Stateful browser theme feature owning active theme selection and single-stylesheet injection. */
export class ThemeRuntime {
  /** Stable identifier stored in `data-partom-theme-id` on the single managed `<style>` element. */
  readonly #styleId: string
  /** Registered theme definitions keyed by theme name. */
  readonly #themes = new Map<string, IThemeDefinition>()
  /** Active subscribers notified whenever the current theme changes. */
  readonly #listeners = new Set<() => void>()
  /** Currently active theme name. */
  #current: string

  /** Creates a `ThemeRuntime` with an optional initial theme name and stylesheet identifier. */
  constructor(initialTheme = 'light', styleId = DEFAULT_THEME_STYLE_ID) {
    this.#current = initialTheme
    this.#styleId = styleId
  }

  /** Registers or updates one or more named theme definitions. */
  registerThemes(map: Readonly<Record<string, IThemeDefinition>>): void {
    for (const [name, def] of Object.entries(map)) {
      this.#themes.set(name, def)
    }
    /** Active theme definition if re-registered while active. */
    const activeDef = this.#themes.get(this.#current)
    if (activeDef !== undefined) {
      this.ensureStylesheet(
        typeof activeDef === 'string' ? activeDef : tokensToCss(this.#current, activeDef)
      )
    }
  }

  /**
   * Ensures exactly ONE `<style data-partom-theme-id="...">` element exists in `document.head` and
   * updates its `.textContent` in place without ever inserting a second `<style>` tag.
   */
  ensureStylesheet(css: string): HTMLStyleElement | undefined {
    if (typeof document === 'undefined') return undefined
    /** Existing managed stylesheet element, if already mounted. */
    let styleEl = document.querySelector<HTMLStyleElement>(
      `style[data-partom-theme-id="${this.#styleId}"]`
    )
    if (styleEl === null) {
      styleEl = document.createElement('style')
      styleEl.dataset.partomThemeId = this.#styleId
      document.head.appendChild(styleEl)
    }
    styleEl.textContent = css
    return styleEl
  }

  /**
   * Activates theme `name`, sets `document.documentElement.dataset.theme`, and updates CSS in
   * place.
   */
  setTheme(name: string): void {
    this.#current = name
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = name
    }
    /** Registered theme definition for `name`, or minimal fallback CSS rule block. */
    const def = this.#themes.get(name)
    const css =
      def !== undefined
        ? typeof def === 'string'
          ? def
          : tokensToCss(name, def)
        : `:root[data-theme="${name}"] { color-scheme: ${name === 'dark' ? 'dark' : 'light'}; }`
    this.ensureStylesheet(css)
    for (const listener of this.#listeners) listener()
  }

  /** Returns the currently active theme name. */
  getTheme = (): string => this.#current

  /** Returns all registered theme names in insertion order. */
  listThemes(): readonly string[] {
    return [...this.#themes.keys()]
  }

  /** Subscribes `fn` to theme changes; returns an unsubscribe callback. */
  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn)
    return () => {
      this.#listeners.delete(fn)
    }
  }
}

/** Singleton runtime theme feature shared across generated pages and event chains. */
export const themeFeature = new ThemeRuntime()

/** React hook subscribing to active theme changes from `themeFeature` (or a custom `ThemeRuntime`). */
export function useTheme(runtime: ThemeRuntime = themeFeature): string {
  return useSyncExternalStore(runtime.subscribe, runtime.getTheme, runtime.getTheme)
}
