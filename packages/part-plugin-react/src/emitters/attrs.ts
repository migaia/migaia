/**
 * Attributes, style, className, and error boundary layer emitter
 * (`framework/react/emitters/attrs.ts`).
 */
import {
  isBinding,
  isI18nRef,
  isItemRef,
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

/** Layer emitter for `aria`, `data`, `className`, `style`/`styleHooks`, and `boundary` wrapping. */
export const attrsLayerEmitter: ILayerEmitter = {
  name: 'attrs',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode, part: IUnit): void {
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

      for (const [k, v] of attrPairs) {
        if (isBinding(v)) {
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
        state.props.push(`attrs={ATTRS_${state.name}}`)
      } else {
        ctx.imports.add('react', 'useMemo')
        const depList = [
          ...bound.map(([k]) => `attr_${ident(k)}`),
          ...(usesItem ? ['item'] : []),
          ...(usesI18n ? ['t'] : [])
        ]
        state.lines.push(
          `  const attrs = useMemo(() => ({ ${entries.join(', ')} }), [${depList.join(', ')}])`
        )
        state.props.push('attrs={attrs}')
      }
    }

    if (node.className) state.props.push(`className={${JSON.stringify(node.className)}}`)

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
