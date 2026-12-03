/**
 * Responsive breakpoint (`responsive`) and interactive/visual state (`states`) validation and
 * deterministic CSS codegen for page nodes (`@migaia/part-host`).
 */
import type { IFinding } from './check.ts'
import {
  NodeStateName,
  type INodeResponsiveLayoutSpec,
  type INodeResponsiveSpec,
  type INodeStateSpec,
  type IPage,
  type IPageNode,
  type IProject
} from './scan-types.ts'

/** Canonical breakpoint media query defaults (overridable via theme `--bp-<name>` tokens). */
export const DEFAULT_BREAKPOINT_QUERIES: Readonly<Record<string, string>> = {
  mobile: '(max-width: 639px)',
  tablet: '(min-width: 640px) and (max-width: 1023px)',
  desktop: '(min-width: 1024px)',
  sm: '(min-width: 640px)',
  md: '(min-width: 768px)',
  lg: '(min-width: 1024px)',
  xl: '(min-width: 1280px)'
}

/** Allowed values for `responsive[bp].layout.display`. */
const ALLOWED_DISPLAY: ReadonlySet<string> = new Set(['flex', 'grid', 'block'])
/** Allowed values for `responsive[bp].layout.direction`. */
const ALLOWED_DIRECTION: ReadonlySet<string> = new Set(['row', 'column'])
/** Allowed values for `responsive[bp].layout.wrap`. */
const ALLOWED_WRAP: ReadonlySet<string> = new Set(['nowrap', 'wrap'])
/** Allowed keys for `node.states`. */
const ALLOWED_STATES: ReadonlySet<string> = new Set(Object.values(NodeStateName))

/** Tailwind variant prefixes corresponding to each canonical responsive breakpoint key. */
export const RESPONSIVE_CLASS_PREFIX: Readonly<Record<string, string>> = {
  mobile: 'max-sm:',
  tablet: 'sm:max-lg:',
  desktop: 'lg:',
  sm: 'sm:',
  md: 'md:',
  lg: 'lg:',
  xl: 'xl:'
}

/** Tailwind variant prefixes corresponding to each canonical interactive/visual state key. */
export const STATE_CLASS_PREFIX: Readonly<Record<NodeStateName, string>> = {
  hover: 'hover:',
  focus: 'focus-visible:',
  disabled: 'disabled:',
  loading: 'data-[state=loading]:',
  empty: 'data-[state=empty]:'
}

/** Prefixes whitespace-delimited utility classes with `variantPrefix` unless already prefixed. */
export function prefixClassList(raw: string | undefined, variantPrefix: string): string[] {
  if (typeof raw !== 'string') return []
  /** Expanded utility tokens. */
  const out: string[] = []
  for (const token of raw.split(/\s+/)) {
    if (token.length === 0) continue
    out.push(token.startsWith(variantPrefix) ? token : `${variantPrefix}${token}`)
  }
  return out
}

/**
 * Expands `responsive[bp].className` and `states[state].className` on a page node into Tailwind
 * variant-prefixed utility tokens shared identically by Tailwind scanning and React codegen.
 */
export function expandNodeLayerClassTokens(node: {
  readonly responsive?: Readonly<Record<string, INodeResponsiveSpec | undefined>>
  readonly states?: Partial<Readonly<Record<NodeStateName, INodeStateSpec | undefined>>>
}): string[] {
  /** Collected variant-prefixed utility tokens. */
  const out: string[] = []
  if (node.responsive !== undefined && typeof node.responsive === 'object') {
    for (const [bp, spec] of Object.entries(node.responsive)) {
      const prefix = RESPONSIVE_CLASS_PREFIX[bp]
      if (prefix === undefined || spec === undefined) continue
      for (const tok of prefixClassList(spec.className, prefix)) out.push(tok)
    }
  }
  if (node.states !== undefined && typeof node.states === 'object') {
    for (const [stateName, spec] of Object.entries(node.states)) {
      if (!ALLOWED_STATES.has(stateName) || spec === undefined) continue
      const prefix = STATE_CLASS_PREFIX[stateName as NodeStateName]
      for (const tok of prefixClassList(spec.className, prefix)) out.push(tok)
    }
  }
  return out
}

/** Sanitizes an identifier into a safe CSS class token. */
function toCssToken(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '-')
}

/** Returns the deterministic scoped CSS class name for a page node (`ts-node-<page>-<node>`). */
export function nodeStyleScopeClass(pageId: string, nodeId: string): string {
  return `ts-node-${toCssToken(pageId)}-${toCssToken(nodeId)}`
}

/** Converts a camelCase CSS property name to kebab-case (preserving `--custom` properties). */
function toCssPropName(prop: string): string {
  if (prop.startsWith('--')) return prop
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
}

/** Extracts optional `--bp-<name>` width overrides from the project's default theme unit. */
function resolveProjectBreakpoints(project: IProject): Readonly<Record<string, string>> {
  const queries: Record<string, string> = { ...DEFAULT_BREAKPOINT_QUERIES }
  for (const unit of project.units.values()) {
    if (unit.kind !== 'theme' || unit.config.kind !== 'theme') continue
    const defaultTokens = unit.config.tokens[unit.config.default]
    if (defaultTokens === undefined) continue
    for (const bp of Object.keys(DEFAULT_BREAKPOINT_QUERIES)) {
      const tokenVal = defaultTokens[`--bp-${bp}`]
      if (typeof tokenVal !== 'string' || tokenVal.trim() === '') continue
      const trimmed = tokenVal.trim()
      if (trimmed.startsWith('(')) {
        queries[bp] = trimmed
      } else if (bp === 'mobile') {
        queries[bp] = `(max-width: ${trimmed})`
      } else {
        queries[bp] = `(min-width: ${trimmed})`
      }
    }
  }
  return queries
}

/** Maps Tailwind/stack justify shorthands to valid CSS `justify-content` values. */
const JUSTIFY_CSS_MAP: Readonly<Record<string, string>> = {
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly'
}

/** Converts a responsive `layout` object into ordered CSS declarations. */
function layoutToCssDecls(layout: INodeResponsiveLayoutSpec | undefined): string[] {
  if (layout === undefined) return []
  const decls: string[] = []
  if (layout.display !== undefined) decls.push(`display: ${layout.display};`)
  if (layout.direction !== undefined) decls.push(`flex-direction: ${layout.direction};`)
  if (layout.wrap !== undefined) decls.push(`flex-wrap: ${layout.wrap};`)
  if (layout.gap !== undefined) decls.push(`gap: ${layout.gap};`)
  if (layout.align !== undefined) decls.push(`align-items: ${layout.align};`)
  if (layout.justify !== undefined) {
    const cssJustify = JUSTIFY_CSS_MAP[layout.justify] ?? layout.justify
    decls.push(`justify-content: ${cssJustify};`)
  }
  if (layout.columns !== undefined) decls.push(`grid-template-columns: ${layout.columns};`)
  if (layout.colSpan !== undefined) decls.push(`grid-column: span ${layout.colSpan};`)
  if (layout.rowSpan !== undefined) decls.push(`grid-row: span ${layout.rowSpan};`)
  if (layout.padding !== undefined) decls.push(`padding: ${layout.padding};`)
  if (layout.margin !== undefined) decls.push(`margin: ${layout.margin};`)
  return decls
}

/** Converts a CSS property map into ordered CSS declarations. */
function styleMapToCssDecls(style: Readonly<Record<string, string>> | undefined): string[] {
  if (style === undefined) return []
  const decls: string[] = []
  for (const [k, v] of Object.entries(style)) {
    if (typeof v === 'string' && v.trim() !== '') {
      decls.push(`${toCssPropName(k)}: ${v};`)
    }
  }
  return decls
}

/** Builds CSS selectors for a node state including `data-preview-state` editor preview support. */
function stateSelectorsFor(baseSelectors: readonly string[], state: NodeStateName): string {
  const parts: string[] = []
  for (const sel of baseSelectors) {
    if (state === 'hover') {
      parts.push(`${sel}:hover`, `${sel}[data-preview-state="hover"]`)
    } else if (state === 'focus') {
      parts.push(`${sel}:focus-visible`, `${sel}[data-preview-state="focus"]`)
    } else if (state === 'disabled') {
      parts.push(
        `${sel}:disabled`,
        `${sel}[aria-disabled="true"]`,
        `${sel}[data-preview-state="disabled"]`
      )
    } else if (state === 'loading') {
      parts.push(`${sel}[data-state="loading"]`, `${sel}[data-preview-state="loading"]`)
    } else if (state === 'empty') {
      parts.push(`${sel}[data-state="empty"]`, `${sel}[data-preview-state="empty"]`)
    }
  }
  return parts.join(', ')
}

/** Walks a page subtree in O(N) appending CSS blocks for `responsive` and `states` layers. */
function collectNodeStyleBlocks(
  page: IPage,
  node: IPageNode,
  breakpoints: Readonly<Record<string, string>>,
  blocks: string[]
): void {
  /** Dual selector matching both dev `data-node` and prod scoped class. */
  const baseSelectors = [
    `[data-node="${page.id}/${node.id}"]`,
    `.${nodeStyleScopeClass(page.id, node.id)}`
  ]
  const joinedSel = baseSelectors.join(', ')

  if (node.responsive !== undefined) {
    for (const [bp, spec] of Object.entries(node.responsive)) {
      const query = breakpoints[bp]
      if (query === undefined || spec === undefined) continue
      const decls: string[] = []
      if (spec.hidden === true) decls.push('display: none !important;')
      for (const d of layoutToCssDecls(spec.layout)) decls.push(d)
      for (const d of styleMapToCssDecls(spec.style)) decls.push(d)
      if (decls.length > 0) {
        blocks.push(`@media ${query} {\n  ${joinedSel} {\n    ${decls.join('\n    ')}\n  }\n}`)
      }
    }
  }

  if (node.states !== undefined) {
    for (const [rawState, spec] of Object.entries(node.states)) {
      if (!ALLOWED_STATES.has(rawState) || spec === undefined) continue
      const decls = styleMapToCssDecls(spec.style)
      if (decls.length > 0) {
        const selector = stateSelectorsFor(baseSelectors, rawState as NodeStateName)
        blocks.push(`${selector} {\n  ${decls.join('\n  ')}\n}`)
      }
    }
  }

  for (const child of node.children ?? []) {
    collectNodeStyleBlocks(page, child, breakpoints, blocks)
  }
}

/**
 * Emits deterministic CSS for all `responsive` and `states` layers across `project.pages`. Returns
 * `''` when no node declares responsive or state CSS rules so existing projects stay untouched.
 */
export function emitProjectNodeStylesCss(project: IProject): string {
  const breakpoints = resolveProjectBreakpoints(project)
  const blocks: string[] = []
  for (const page of project.pages) {
    collectNodeStyleBlocks(page, page.root, breakpoints, blocks)
  }
  if (blocks.length === 0) return ''
  return `/* Generated by @migaia/part-host: responsive & state node rules */\n${blocks.join('\n\n')}\n`
}

/** Validates a node's `responsive` and `states` layer shapes in O(K) and records any findings. */
export function validateNodeResponsiveAndStates(
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  const where = `node "${node.id}"`
  if (node.responsive !== undefined) {
    if (
      typeof node.responsive !== 'object' ||
      node.responsive === null ||
      Array.isArray(node.responsive)
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        address: `node:${page.id}/${node.id}`,
        message: `${where}: responsive must be an object keyed by breakpoint name`
      })
    } else {
      for (const [bp, rawSpec] of Object.entries(node.responsive)) {
        if (DEFAULT_BREAKPOINT_QUERIES[bp] === undefined) {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: unknown responsive breakpoint "${bp}" (expected one of: ${Object.keys(DEFAULT_BREAKPOINT_QUERIES).join(', ')})`
          })
          continue
        }
        const spec = rawSpec as INodeResponsiveSpec | undefined
        if (
          spec === undefined ||
          typeof spec !== 'object' ||
          spec === null ||
          Array.isArray(spec)
        ) {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: responsive.${bp} must be an object`
          })
          continue
        }
        if (spec.hidden !== undefined && typeof spec.hidden !== 'boolean') {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: responsive.${bp}.hidden must be a boolean`
          })
        }
        if (spec.layout !== undefined) {
          const l = spec.layout
          if (l.display !== undefined && !ALLOWED_DISPLAY.has(l.display)) {
            findings.push({
              level: 'error',
              path: page.path,
              address: `node:${page.id}/${node.id}`,
              message: `${where}: responsive.${bp}.layout.display "${String(l.display)}" must be flex, grid, or block`
            })
          }
          if (l.direction !== undefined && !ALLOWED_DIRECTION.has(l.direction)) {
            findings.push({
              level: 'error',
              path: page.path,
              address: `node:${page.id}/${node.id}`,
              message: `${where}: responsive.${bp}.layout.direction "${String(l.direction)}" must be row or column`
            })
          }
          if (l.wrap !== undefined && !ALLOWED_WRAP.has(l.wrap)) {
            findings.push({
              level: 'error',
              path: page.path,
              address: `node:${page.id}/${node.id}`,
              message: `${where}: responsive.${bp}.layout.wrap "${String(l.wrap)}" must be nowrap or wrap`
            })
          }
          if (
            l.colSpan !== undefined &&
            (typeof l.colSpan !== 'number' || !Number.isInteger(l.colSpan) || l.colSpan < 1)
          ) {
            findings.push({
              level: 'error',
              path: page.path,
              address: `node:${page.id}/${node.id}`,
              message: `${where}: responsive.${bp}.layout.colSpan must be a positive integer`
            })
          }
          if (
            l.rowSpan !== undefined &&
            (typeof l.rowSpan !== 'number' || !Number.isInteger(l.rowSpan) || l.rowSpan < 1)
          ) {
            findings.push({
              level: 'error',
              path: page.path,
              address: `node:${page.id}/${node.id}`,
              message: `${where}: responsive.${bp}.layout.rowSpan must be a positive integer`
            })
          }
        }
      }
    }
  }

  if (node.states !== undefined) {
    if (typeof node.states !== 'object' || node.states === null || Array.isArray(node.states)) {
      findings.push({
        level: 'error',
        path: page.path,
        address: `node:${page.id}/${node.id}`,
        message: `${where}: states must be an object keyed by state name`
      })
    } else {
      for (const [stateName, rawSpec] of Object.entries(node.states)) {
        if (!ALLOWED_STATES.has(stateName)) {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: unknown node state "${stateName}" (expected one of: ${[...ALLOWED_STATES].join(', ')})`
          })
          continue
        }
        const spec = rawSpec as INodeStateSpec | undefined
        if (
          spec === undefined ||
          typeof spec !== 'object' ||
          spec === null ||
          Array.isArray(spec)
        ) {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: states.${stateName} must be an object`
          })
          continue
        }
        if (spec.className !== undefined && typeof spec.className !== 'string') {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: states.${stateName}.className must be a string`
          })
        }
        if (
          spec.props !== undefined &&
          (typeof spec.props !== 'object' || spec.props === null || Array.isArray(spec.props))
        ) {
          findings.push({
            level: 'error',
            path: page.path,
            address: `node:${page.id}/${node.id}`,
            message: `${where}: states.${stateName}.props must be a plain object`
          })
        }
      }
    }
  }
}
