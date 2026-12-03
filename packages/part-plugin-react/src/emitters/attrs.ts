/**
 * Attributes, style, className, and error boundary layer emitter
 * (`framework/react/emitters/attrs.ts`).
 */
import {
  expandNodeLayerClassTokens,
  isBinding,
  isI18nRef,
  isItemRef,
  nodeStyleScopeClass,
  type IBinding,
  type IPageNode,
  type IUnit
} from '@migaia/part-host'
import {
  ident,
  RUNTIME_REACT,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'

/** Keys of `style` that place a node inside a free-layout parent rather than inline on the part. */
const PLACEMENT = new Set(['x', 'y', 'w', 'h'])

/** Returns true when `node` declares at least one responsive or interactive state rule. */
export function hasNodeStyleLayers(node: IPageNode): boolean {
  return (
    (node.responsive !== undefined && Object.keys(node.responsive).length > 0) ||
    (node.states !== undefined && Object.keys(node.states).length > 0)
  )
}

/** Extracts per-state `className` overrides from `node.states`, or `undefined` when none exist. */
function collectStateClassNames(node: IPageNode): Readonly<Record<string, string>> | undefined {
  if (node.states === undefined) return undefined
  /** Map of state name -> non-empty utility class string. */
  const out: Record<string, string> = {}
  /** Count of states with a non-empty className override. */
  let count = 0
  for (const [stateName, spec] of Object.entries(node.states)) {
    const trimmed = typeof spec?.className === 'string' ? spec.className.trim() : ''
    if (trimmed.length === 0) continue
    out[stateName] = trimmed
    count += 1
  }
  return count > 0 ? out : undefined
}

/**
 * Extracts and removes any prior `className={...}` entry from `state.props` so `attrsLayerEmitter`
 * always emits at most one merged `className` attribute per JSX element.
 */
function takeExistingClassNameExpr(props: string[]): {
  readonly staticText?: string
  readonly dynamicExpr?: string
} {
  for (let i = 0; i < props.length; i += 1) {
    const entry = props[i] ?? ''
    if (!entry.startsWith('className={') || !entry.endsWith('}')) continue
    props.splice(i, 1)
    const inner = entry.slice('className={'.length, -1).trim()
    if (inner.startsWith('"') && inner.endsWith('"')) {
      return { staticText: JSON.parse(inner) as string }
    }
    return { dynamicExpr: inner }
  }
  return {}
}

/**
 * Attribute value standing for the position of the template row being rendered (`itemIndex`). The
 * page emitter sets it as `data-item-index` on a dev marker carried through `attrs`, so a row of a
 * part that must stay a direct child of its parent (a table row) is named without a wrapper.
 */
export const ROW_INDEX_ATTR = Object.freeze({ $rowIndex: true })

/** Layer emitter for `aria`, `data`, `className`, `style`/`styleHooks`, and `boundary` wrapping. */
export const attrsLayerEmitter: ILayerEmitter = {
  name: 'attrs',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode, part: IUnit): void {
    /** True when dev live preview-state bridging applies to this node. */
    const devPreview = ctx.dev && !state.inTemplate
    /**
     * Merged attribute map: behavior-derived attrs first, then explicit `node.attrs`,
     * `node.tabIndex`, `node.aria`, and `node.data`.
     */
    const mergedAttrs = new Map<string, unknown>(state.extraAttrs)
    for (const [k, v] of Object.entries(node.attrs ?? {})) mergedAttrs.set(k, v)
    if (node.tabIndex !== undefined) mergedAttrs.set('tabIndex', node.tabIndex)
    for (const [k, v] of Object.entries(node.aria ?? {})) {
      mergedAttrs.set(k === 'role' ? 'role' : `aria-${k}`, v)
    }
    for (const [k, v] of Object.entries(node.data ?? {})) mergedAttrs.set(`data-${k}`, v)
    const attrPairs: [string, unknown][] = [...mergedAttrs.entries()]
    if (attrPairs.length > 0) {
      const bound: [string, IBinding][] = []
      let dynamic = false
      let usesItem = false
      let usesI18n = false
      let usesRowIndex = false

      for (const [k, v] of attrPairs) {
        if (v === ROW_INDEX_ATTR) {
          usesRowIndex = true
          dynamic = true
        } else if (isBinding(v)) {
          bound.push([k, v])
          dynamic = true
        } else if (isItemRef(v)) {
          usesItem = true
          dynamic = true
        } else if (isI18nRef(v)) {
          usesI18n = true
          dynamic = true
        }
      }

      for (const [k, v] of bound) {
        state.lines.push(`  const attr_${ident(k)} = ${bindingExpr(ctx, state, v)}`)
      }
      const entries = attrPairs.map(([k, v]) => {
        if (v === ROW_INDEX_ATTR) return `${JSON.stringify(k)}: itemIndex`
        if (isBinding(v)) return `${JSON.stringify(k)}: attr_${ident(k)}`
        if (isItemRef(v)) {
          const expr = v.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(v.$item)}]`
          return `${JSON.stringify(k)}: ${expr}`
        }
        if (isI18nRef(v)) {
          state.needT = true
          const args = v.args ? `, ${JSON.stringify(v.args)}` : ''
          return `${JSON.stringify(k)}: t(${JSON.stringify(v.$t)}${args})`
        }
        return `${JSON.stringify(k)}: ${JSON.stringify(v)}`
      })

      if (!dynamic) {
        state.hoisted.push(`const ATTRS_${state.name} = { ${entries.join(', ')} } as const`)
        if (devPreview) {
          ctx.imports.add('react', 'useMemo')
          ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'mergePreviewStateAttrs')
          state.lines.push(
            `  const attrs = useMemo(() => mergePreviewStateAttrs(ATTRS_${state.name}, previewState), [previewState])`
          )
          state.props.push('attrs={attrs}')
        } else {
          state.props.push(`attrs={ATTRS_${state.name}}`)
        }
      } else {
        ctx.imports.add('react', 'useMemo')
        const depList = [
          ...bound.map(([k]) => `attr_${ident(k)}`),
          ...(usesItem ? ['item'] : []),
          ...(usesRowIndex ? ['itemIndex'] : []),
          ...(usesI18n ? ['t'] : [])
        ]
        if (devPreview) {
          ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'mergePreviewStateAttrs')
          state.lines.push(
            `  const attrs = useMemo(() => mergePreviewStateAttrs({ ${entries.join(', ')} }, previewState), [${[...depList, 'previewState'].join(', ')}])`
          )
        } else {
          state.lines.push(
            `  const attrs = useMemo(() => ({ ${entries.join(', ')} }), [${depList.join(', ')}])`
          )
        }
        state.props.push('attrs={attrs}')
      }
    } else if (devPreview) {
      ctx.imports.add('react', 'useMemo')
      ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'mergePreviewStateAttrs')
      state.lines.push(
        '  const attrs = useMemo(() => mergePreviewStateAttrs(undefined, previewState), [previewState])'
      )
      state.props.push('attrs={attrs}')
    }

    /** Optional scoped CSS class linking this node to emitted `node-styles.css` rules. */
    const scopeClass = hasNodeStyleLayers(node)
      ? nodeStyleScopeClass(ctx.page.id, node.id)
      : undefined
    /** Variant-prefixed Tailwind utility tokens from `node.responsive` and `node.states`. */
    const layerClassTokens = [
      ...expandNodeLayerClassTokens(node),
      ...(ctx.layoutPlan?.containerClasses.get(node.id) ?? [])
    ]
    /** Any prior `className` emitted by `propsLayerEmitter` or `bindingsLayerEmitter`. */
    const priorClass = takeExistingClassNameExpr(state.props)
    /** Combined static class string across props, node layer, scope class, and variant tokens. */
    const staticParts: string[] = []
    if (priorClass.staticText !== undefined && priorClass.staticText.trim().length > 0) {
      staticParts.push(priorClass.staticText.trim())
    }
    if (typeof node.className === 'string' && node.className.trim().length > 0) {
      staticParts.push(node.className.trim())
    }
    if (scopeClass !== undefined) staticParts.push(scopeClass)
    for (const tok of layerClassTokens) staticParts.push(tok)
    /** Merged static class string when non-empty. */
    const combinedStaticClass = staticParts.join(' ')
    /** Base className expression combining dynamic prior prop and static segments. */
    const baseClassExpr =
      priorClass.dynamicExpr !== undefined
        ? combinedStaticClass.length > 0
          ? `[${priorClass.dynamicExpr}, ${JSON.stringify(combinedStaticClass)}].filter(Boolean).join(' ')`
          : priorClass.dynamicExpr
        : combinedStaticClass.length > 0
          ? JSON.stringify(combinedStaticClass)
          : undefined
    /** Dev-only per-state `className` overrides applied dynamically during state preview. */
    const stateClasses = devPreview ? collectStateClassNames(node) : undefined
    if (stateClasses !== undefined) {
      ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'mergePreviewStateClassName')
      state.hoisted.push(
        `const STATE_CLASS_${state.name} = ${JSON.stringify(stateClasses)} as const`
      )
      state.props.push(
        `className={mergePreviewStateClassName(${baseClassExpr ?? 'undefined'}, previewState, STATE_CLASS_${state.name})}`
      )
    } else if (baseClassExpr !== undefined) {
      state.props.push(`className={${baseClassExpr}}`)
    }

    const styleHooks = part.config.kind === 'part' ? (part.config.styleHooks ?? {}) : {}
    const styleObj: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(node.style ?? {})) {
      if (PLACEMENT.has(k)) continue
      styleObj[k in styleHooks ? `--${k}` : k] = v
    }
    if (Object.keys(styleObj).length > 0) {
      state.hoisted.push(`const STYLE_${state.name} = ${JSON.stringify(styleObj)} as const`)
      state.props.push(`style={STYLE_${state.name}}`)
    }
  },
  wrapElement(
    ctx: IPageEmitCtx,
    _state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    if (!node.boundary) return element
    if (ctx.layerEmitters.some((layer) => layer.name === 'boundary')) return element
    ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'NodeErrorBoundary')
    const fb = node.boundary.fallbackText
      ? ` fallbackText={${JSON.stringify(node.boundary.fallbackText)}}`
      : ''
    return `<NodeErrorBoundary${fb}>${element}</NodeErrorBoundary>`
  }
}
