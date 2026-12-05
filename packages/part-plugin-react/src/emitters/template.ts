/**
 * List template layer emitter (`framework/react/emitters/template.ts`): Binds `node.template.rows`
 * and renders mapped children passing `{ item, itemIndex }`, supports row-level O(1) keyed
 * subscriptions (`template.rowSubscribe: true`), and combines cleanly with `<VirtualList>`
 * windowing (`node.template.virtual`).
 */
import type { IBinding, IPageNode } from '@migaia/part-host'
import {
  ensureStoreVar,
  ident,
  RUNTIME_REACT,
  RUNTIME_VIRTUAL_LIST,
  spec,
  storeEmitterOf,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx,
  type IRowSubscribeState
} from '../layer-emitter.ts'
import { bindingExpr, parseResourceBinding } from './bindings.ts'

/** Field of a resource request snapshot that holds the operation result. */
const SNAPSHOT_DATA = 'data'

/**
 * True when `rows` binds a resource operation without a path: its value is the request snapshot,
 * whose `data` holds the list a template iterates.
 */
function readsResourceSnapshot(rows: IBinding): boolean {
  return 'resource' in rows && parseResourceBinding(rows).fieldPath === undefined
}

/**
 * Layer emitter binding `node.template.rows` (or keyed `useStoreRowKeys` + memoized `RowItem` when
 * `rowSubscribe` is enabled).
 */
export const templateLayerEmitter: ILayerEmitter = {
  name: 'template',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    const tpl = node.template
    if (tpl === undefined) return
    /** True when row-level O(1) subscription should be emitted for a keyed store array. */
    const canRowSub =
      tpl.rowSubscribe === true &&
      typeof tpl.itemKey === 'string' &&
      tpl.itemKey.length > 0 &&
      'store' in tpl.rows &&
      storeEmitterOf(ctx.project, tpl.rows.store) === undefined &&
      (node.children?.length ?? 0) > 0
    if (canRowSub && 'store' in tpl.rows) {
      const storeId = tpl.rows.store
      const selectPath = tpl.rows.select
      const storeVar = ensureStoreVar(ctx, state, storeId)
      const stateType = `IState_${ident(storeId)}`
      const wiringSpec = spec(ctx.file, ctx.wiringFile)
      const reactRuntime = spec(ctx.file, RUNTIME_REACT)
      ctx.imports.add(wiringSpec, `type ${stateType}`)
      ctx.imports.add(reactRuntime, 'useStoreRowKeys')
      ctx.imports.add(reactRuntime, 'useStoreRowByKey')
      ctx.imports.add('react', 'memo')
      const selName = ctx.selectors.storeField(storeId, selectPath, stateType)
      const rowKeysVar = 'tplRowKeys'
      const rowItemName = `RowItem_${state.name}`
      state.lines.push(
        `  const ${rowKeysVar} = useStoreRowKeys(${storeVar}, ${selName}, ${JSON.stringify(tpl.itemKey)})`
      )
      const inner = (node.children ?? [])
        .map((c) => `<Node_${ident(c.id)} item={item} itemIndex={props.itemIndex} />`)
        .join('')
      let bodyReturn: string
      if ((node.children?.length ?? 0) > 1) {
        ctx.imports.add('react', 'Fragment')
        bodyReturn = `<Fragment>${inner}</Fragment>`
      } else {
        bodyReturn = inner
      }
      state.hoisted.push(
        [
          `const ${rowItemName} = memo(function ${rowItemName}(props: { readonly rowKey: string; readonly itemIndex: number; readonly rowStore: any }) {`,
          `  const item = useStoreRowByKey(props.rowStore, ${selName}, ${JSON.stringify(tpl.itemKey)}, props.rowKey, props.itemIndex)`,
          '  if (item === undefined) return null',
          `  return ${bodyReturn}`,
          '})'
        ].join('\n')
      )
      state.rowSub = { rowKeysVar, rowItemName, storeVar }
      return
    }
    state.rowsVar = 'tplRows'
    /** Expression of the bound rows value. */
    const rowsValue = bindingExpr(ctx, state, tpl.rows)
    state.lines.push(
      `  const ${state.rowsVar} = ${readsResourceSnapshot(tpl.rows) ? `(${rowsValue})?.${SNAPSHOT_DATA}` : rowsValue}`
    )
  }
}

/**
 * Emits child JSX (regular children, `template` mapped list, row-subscribed `RowItem`, or
 * `<VirtualList>`) for one node.
 */
export function emitNodeChildren(
  ctx: IPageEmitCtx,
  node: IPageNode,
  inTemplate: boolean,
  rowsVar: string | undefined,
  rowSub?: IRowSubscribeState
): string {
  if (node.template !== undefined && rowSub !== undefined) {
    const virtual = node.template.virtual
    if (virtual !== undefined) {
      ctx.imports.add(spec(ctx.file, RUNTIME_VIRTUAL_LIST), 'VirtualList')
      const overscanAttr = virtual.overscan !== undefined ? ` overscan={${virtual.overscan}}` : ''
      const heightAttr = virtual.height !== undefined ? ` height={${virtual.height}}` : ''
      return `<VirtualList rows={${rowSub.rowKeysVar}} itemHeight={${virtual.itemHeight}}${overscanAttr}${heightAttr} getKey={(rowKey) => rowKey} renderRow={(rowKey, itemIndex) => <${rowSub.rowItemName} rowKey={rowKey} itemIndex={itemIndex} rowStore={${rowSub.storeVar}} />} />`
    }
    return `{${rowSub.rowKeysVar}.map((rowKey, itemIndex) => <${rowSub.rowItemName} key={rowKey} rowKey={rowKey} itemIndex={itemIndex} rowStore={${rowSub.storeVar}} />)}`
  }
  if (node.template !== undefined && rowsVar !== undefined) {
    const keyField = node.template.itemKey
    const keyExpr = keyField
      ? `String((item as any)?.[${JSON.stringify(keyField)}] ?? itemIndex)`
      : 'String(itemIndex)'
    const inner = (node.children ?? [])
      .map((c) => `<Node_${ident(c.id)} item={item} itemIndex={itemIndex} />`)
      .join('')
    const virtual = node.template.virtual
    if (virtual !== undefined) {
      if ((node.children?.length ?? 0) === 0) return ''
      ctx.imports.add(spec(ctx.file, RUNTIME_VIRTUAL_LIST), 'VirtualList')
      let renderRowExpr: string
      if ((node.children?.length ?? 0) > 1) {
        ctx.imports.add('react', 'Fragment')
        renderRowExpr = `(item, itemIndex) => <Fragment>${inner}</Fragment>`
      } else {
        const c = node.children![0]
        renderRowExpr = `(item, itemIndex) => <Node_${ident(c.id)} item={item} itemIndex={itemIndex} />`
      }
      const overscanAttr = virtual.overscan !== undefined ? ` overscan={${virtual.overscan}}` : ''
      const heightAttr = virtual.height !== undefined ? ` height={${virtual.height}}` : ''
      const getKeyAttr = keyField ? ` getKey={(item, itemIndex) => ${keyExpr}}` : ''
      return `<VirtualList rows={(Array.isArray(${rowsVar}) ? ${rowsVar} : []) as any[]} itemHeight={${virtual.itemHeight}}${overscanAttr}${heightAttr}${getKeyAttr} renderRow={${renderRowExpr}} />`
    }
    if ((node.children?.length ?? 0) > 1) {
      ctx.imports.add('react', 'Fragment')
      return `{((Array.isArray(${rowsVar}) ? ${rowsVar} : []) as any[]).map((item, itemIndex) => <Fragment key={${keyExpr}}>${inner}</Fragment>)}`
    }
    if ((node.children?.length ?? 0) === 1) {
      const c = node.children![0]
      return `{((Array.isArray(${rowsVar}) ? ${rowsVar} : []) as any[]).map((item, itemIndex) => <Node_${ident(c.id)} key={${keyExpr}} item={item} itemIndex={itemIndex} />)}`
    }
    return ''
  }
  if (inTemplate) {
    return (node.children ?? [])
      .map((c) => `<Node_${ident(c.id)} item={item} itemIndex={itemIndex} />`)
      .join('')
  }
  return (node.children ?? []).map((c) => `<Node_${ident(c.id)} />`).join('')
}
