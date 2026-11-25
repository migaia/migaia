/**
 * Props & DataTable columns layer emitter (`framework/react/emitters/props.ts`): Emits static
 * literal props, hoisted objects, `$t`/`$item` props, and DataTable custom/template cells.
 */
import type { IColumn, IColumnTemplateNode } from '@migaia/part-host'
import { isI18nRef, isItemRef, type IPageNode, type IProject } from '@migaia/part-host'
import {
  DEFINE_FILE,
  ident,
  requirePart,
  spec,
  type ILayerEmitter,
  type Imports,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'

/**
 * Emits inline JSX for one node inside a DataTable column template subtree; `{ "$item": ... }`
 * reads `item`.
 */
export function emitColumnTemplateElement(
  project: IProject,
  tpl: IColumnTemplateNode,
  file: string,
  imports: Imports
): string {
  const part = requirePart(project, tpl.part)
  if (part.config.kind !== 'part') return 'null'
  const compName = `Part_${ident(part.id)}`
  imports.add(spec(file, part.file), `${part.config.component} as ${compName}`)
  const props: string[] = []
  for (const [k, v] of Object.entries(tpl.props ?? {})) {
    if (isItemRef(v)) {
      const expr = v.$item === true ? 'item' : `item[${JSON.stringify(v.$item)}]`
      props.push(`${k}={${expr} as any}`)
    } else {
      props.push(`${k}={${JSON.stringify(v)}}`)
    }
  }
  const aria = Object.entries(tpl.aria ?? {})
  if (aria.length > 0) {
    const entries = aria.map(([k, v]) => {
      const expr = isItemRef(v)
        ? v.$item === true
          ? 'item'
          : `item[${JSON.stringify(v.$item)}]`
        : JSON.stringify(v)
      return `'aria-${k}': ${expr}`
    })
    props.push(`attrs={{ ${entries.join(', ')} }}`)
  }
  if (tpl.style && Object.keys(tpl.style).length > 0)
    props.push(`style={${JSON.stringify(tpl.style)}}`)
  const children = (tpl.children ?? [])
    .map((c) => emitColumnTemplateElement(project, c, file, imports))
    .join('')
  const attrs = props.length > 0 ? ` ${props.join(' ')}` : ''
  return children === ''
    ? `<${compName}${attrs} />`
    : `<${compName}${attrs}>${children}</${compName}>`
}

/**
 * Layer emitter for `node.props` (including DataTable `columns`, custom cells, and inline
 * templates).
 */
export const propsLayerEmitter: ILayerEmitter = {
  name: 'props',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    for (const [prop, value] of Object.entries(node.props ?? {})) {
      if (prop === 'columns' && Array.isArray(value)) {
        const cols = value as readonly IColumn[]
        const runtimeCols: Record<string, unknown>[] = []
        const cellEntries: string[] = []
        const defineSpec = spec(ctx.file, DEFINE_FILE)
        for (let i = 0; i < cols.length; i += 1) {
          const col = cols[i]
          const { cell: _cell, template: _tpl, ...runtimeCol } = col
          runtimeCols.push(runtimeCol)
          if (col.template !== undefined) {
            ctx.imports.add('react', 'memo')
            ctx.imports.add(defineSpec, 'type ICellRenderProps')
            const tplName = `Cell_${state.name}_${i}`
            const tplJsx = emitColumnTemplateElement(
              ctx.project,
              col.template,
              ctx.file,
              ctx.imports
            )
            state.hoisted.push(
              `/** template "${col.template.id}" · column ${i} of "${node.id}" */`,
              `const ${tplName} = memo(function ${tplName}(cellProps: ICellRenderProps) {\n  const item = cellProps.row\n  return ${tplJsx}\n}, (a, b) => a.row === b.row && a.value === b.value)`
            )
            cellEntries.push(`${i}: ${tplName}`)
          } else if (col.cell !== undefined) {
            const cellPart = requirePart(ctx.project, col.cell)
            if (cellPart.config.kind === 'part') {
              const cellComp = `Part_${ident(cellPart.id)}`
              ctx.imports.add(
                spec(ctx.file, cellPart.file),
                `${cellPart.config.component} as ${cellComp}`
              )
              cellEntries.push(`${i}: ${cellComp}`)
            }
          }
        }
        state.hoisted.push(
          `const PROP_${state.name}_${ident(prop)} = ${JSON.stringify(runtimeCols)} as const`
        )
        state.props.push(`${prop}={PROP_${state.name}_${ident(prop)}}`)
        if (cellEntries.length > 0) {
          ctx.imports.add(defineSpec, 'type ICellComponent')
          state.hoisted.push(
            `const CELLS_${state.name}: Readonly<Record<number, ICellComponent>> = { ${cellEntries.join(', ')} }`
          )
          state.props.push(`cells={CELLS_${state.name}}`)
        }
      } else if (isI18nRef(value)) {
        state.needT = true
        const args = value.args ? `, ${JSON.stringify(value.args)}` : ''
        state.props.push(`${prop}={t(${JSON.stringify(value.$t)}${args})}`)
      } else if (isItemRef(value)) {
        const expr =
          value.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(value.$item)}]`
        state.props.push(`${prop}={${expr} as any}`)
      } else if (value !== null && typeof value === 'object') {
        state.hoisted.push(
          `const PROP_${state.name}_${ident(prop)} = ${JSON.stringify(value)} as const`
        )
        state.props.push(`${prop}={PROP_${state.name}_${ident(prop)}}`)
      } else {
        state.props.push(`${prop}={${JSON.stringify(value)}}`)
      }
    }
  }
}
