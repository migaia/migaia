/**
 * Style units (`styles/<id>.ts`, `defineStyle`): the look of one component as data. This module
 * renders units to CSS, tells which unit styles a class, and checks that a project restyles library
 * classes instead of writing loose CSS.
 */
import { resolveLocalizedText, type IStyleConfig, type IStyleRules } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { join } from 'node:path'
import { createPluginRegistry } from './plugin-registry.ts'
import { scanPluginUnits } from './scan-extras.ts'
import { moduleFile } from './scan-plugins.ts'
import type { IFinding } from './check.ts'
import type { IProject, IUnit, IUnitOrigin } from './scan-types.ts'
import { hostErrorText } from './text.ts'

/** Class names written in a selector. */
const CLASS_IN_SELECTOR = /\.(-?[a-zA-Z_][\w-]*)/g

/** Renders the declarations and nested rules of one block; a list value is a fallback chain. */
function renderRules(rules: IStyleRules, indent: string, out: string[]): void {
  for (const [key, value] of Object.entries(rules)) {
    if (typeof value === 'string') out.push(`${indent}${key}: ${value};`)
    else if (Array.isArray(value)) for (const item of value) out.push(`${indent}${key}: ${item};`)
    else {
      out.push(`${indent}${key} {`)
      renderRules(value as IStyleRules, `${indent}  `, out)
      out.push(`${indent}}`)
    }
  }
}

/** Renders one unit, without its imports. */
function renderUnit(id: string, config: IStyleConfig): string {
  /** Output lines. */
  const lines = [`/* ${resolveLocalizedText(config.title, 'en') ?? id} (style:${id}) */`]
  for (const source of config.sources ?? []) lines.push(`@source "${source}";`)
  for (const [name, selector] of Object.entries(config.variants ?? {}))
    lines.push(`@custom-variant ${name} (${selector});`)
  renderRules(config.rules, '', lines)
  return lines.join('\n')
}

/**
 * Units of `units` that are styles, by `order` and then by the order given. Units are grouped by
 * order, and integer keys of an object are listed in ascending order.
 */
function orderedStyles(
  units: Iterable<IUnit>,
  origin: IUnitOrigin | undefined
): readonly (readonly [string, IStyleConfig])[] {
  /** Units of each order; a missing order counts as 0. */
  const buckets: Record<number, (readonly [string, IStyleConfig])[]> = {}
  for (const unit of units) {
    if (unit.config.kind !== 'style' || (origin !== undefined && unit.origin !== origin)) continue
    const order = Math.max(0, Math.trunc(unit.config.order ?? 0))
    buckets[order] ??= []
    buckets[order].push([unit.id, unit.config])
  }
  return Object.values(buckets).flat()
}

/**
 * Stylesheet of the style units in `units` (of one `origin` when given): imports first, then every
 * unit by `order`.
 */
export function renderStyleCss(units: Iterable<IUnit>, origin?: IUnitOrigin): string {
  /** Style units in output order. */
  const styles = orderedStyles(units, origin)
  /** Imports must come before every other rule. */
  const imports: string[] = []
  for (const [, config] of styles)
    for (const path of config.imports ?? []) imports.push(`@import '${path}';`)
  /** Rendered blocks. */
  const blocks = imports.length === 0 ? [] : [imports.join('\n')]
  for (const [id, config] of styles) blocks.push(renderUnit(id, config))
  return blocks.length === 0 ? '' : `${blocks.join('\n\n')}\n`
}

/**
 * Stylesheet of the plugin in `pluginDir`, built from its style units. A plugin ships the result as
 * a plain CSS file, so apps load it without reading the units.
 */
export function renderPluginStyles(pluginDir: string, name: string, stylesDir: string): string {
  /** Units of the plugin. */
  const units = new Map<string, IUnit>()
  scanPluginUnits(join(pluginDir, stylesDir), stylesDir, 'style', 'defineStyle', {
    pluginName: name,
    moduleFile,
    units,
    unitFiles: new Set(),
    registry: createPluginRegistry()
  })
  return `/* GENERATED from ${stylesDir}/*.ts (defineStyle). Edit the units, not this file. */\n${renderStyleCss(units.values())}`
}

/** Adds every selector of `rules`, including those inside at-rules and nested rules, to `out`. */
function collectSelectors(rules: IStyleRules, out: string[]): void {
  for (const [key, value] of Object.entries(rules)) {
    if (typeof value === 'string' || Array.isArray(value)) continue
    if (!key.startsWith('@')) out.push(key)
    collectSelectors(value as IStyleRules, out)
  }
}

/** Adds style unit key `unit` to the units of class `name`. */
function addOwner(index: Map<string, Set<string>>, name: string, unit: string): void {
  /** Units known so far. */
  const owners = index.get(name)
  if (owners === undefined) index.set(name, new Set([unit]))
  else owners.add(unit)
}

/**
 * Style units of each class: those with a rule the class leads (`.ts-card .title` belongs to
 * `ts-card`). A class that never leads a rule belongs to the units that mention it.
 */
export function styleClassIndex(units: Iterable<IUnit>): ReadonlyMap<string, ReadonlySet<string>> {
  /** Units by leading class. */
  const leading = new Map<string, Set<string>>()
  /** Units by any other class. */
  const inner = new Map<string, Set<string>>()
  for (const unit of units) {
    if (unit.config.kind !== 'style') continue
    /** Graph key of the unit. */
    const key = `style:${unit.id}`
    /** Every selector of the unit. */
    const selectors: string[] = []
    collectSelectors(unit.config.rules, selectors)
    for (const selector of selectors)
      for (const part of selector.split(',')) {
        /** Whether the next class leads this selector. */
        let leads = true
        for (const match of part.matchAll(CLASS_IN_SELECTOR)) {
          addOwner(leads ? leading : inner, match[1] as string, key)
          leads = false
        }
      }
  }
  for (const [name, owners] of inner) if (!leading.has(name)) leading.set(name, owners)
  return leading
}

/** Class index of each scanned project, built when its first class name is looked up. */
const classIndexes = new WeakMap<IProject, ReadonlyMap<string, ReadonlySet<string>>>()

/** Style unit keys for the classes of a `className` string, each once. */
export function stylesOfClassName(project: IProject, className: unknown): ReadonlySet<string> {
  /** Keys found. */
  const keys = new Set<string>()
  if (typeof className !== 'string') return keys
  /** Style units by class. */
  const index = classIndexes.get(project) ?? styleClassIndex(project.units.values())
  classIndexes.set(project, index)
  for (const token of className.split(/\s+/))
    for (const key of index.get(token) ?? []) keys.add(key)
  return keys
}

/** Reports every `!important` value in `rules`. */
function checkImportant(unit: IUnit, rules: IStyleRules, findings: IFinding[]): void {
  for (const [key, value] of Object.entries(rules)) {
    if (typeof value === 'string' || Array.isArray(value)) {
      if (/!important/i.test(String(value)))
        findings.push(rawCssFinding(unit, `property "${key}" uses !important`))
    } else checkImportant(unit, value as IStyleRules, findings)
  }
}

/** `THEME_RAW_CSS` finding for style unit `unit`. */
function rawCssFinding(unit: IUnit, detail: string): IFinding {
  return {
    level: 'error',
    path: unit.path,
    code: HostErrorCode.THEME_RAW_CSS,
    address: `style:${unit.id}`,
    message: `[${HostErrorCode.THEME_RAW_CSS}] ${hostErrorText.styleRawCss(unit.id, detail)}`
  }
}

/** Classes the styles of the project's plugins define. */
function libraryClasses(project: IProject): ReadonlySet<string> {
  /** Style units that come with a plugin. */
  const units: IUnit[] = []
  for (const unit of project.units.values())
    if (unit.kind === 'style' && unit.origin !== 'project') units.push(unit)
  return new Set(styleClassIndex(units).keys())
}

/**
 * Reports project styles that go beyond restyling: a selector naming no library class or an unknown
 * one, and `!important`. Page layout belongs to parts and props, not to CSS.
 */
export function checkProjectStyles(project: IProject, findings: IFinding[]): void {
  /** Classes a project may restyle. */
  const known = libraryClasses(project)
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project' || unit.config.kind !== 'style') continue
    /** Selectors of the unit. */
    const selectors: string[] = []
    collectSelectors(unit.config.rules, selectors)
    for (const selector of selectors)
      for (const part of selector.split(',')) {
        /** Classes the selector names. */
        const classes = [...part.matchAll(CLASS_IN_SELECTOR)]
        if (classes.length === 0 || classes.some((match) => !known.has(match[1] as string)))
          findings.push(
            rawCssFinding(unit, `selector "${part.trim()}" does not restyle a library class`)
          )
      }
    checkImportant(unit, unit.config.rules, findings)
  }
}
