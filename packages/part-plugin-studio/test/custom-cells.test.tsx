import type { ICellRenderProps, IColumn, IPage } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  ERROR_SOURCE,
  listCellParts,
  PartStudioErrorCode,
  setColumnCustomCell,
  StudioColumnEditor,
  type ICellPartOption
} from '../src/runtime-entry.ts'

/** Custom `role: 'cell'` renderer used to prove live preview invocation and `cellProps` forwarding. */
function StatusPillCell(
  props: ICellRenderProps<{ readonly tone?: string; readonly prefix?: string }>
) {
  return (
    <span data-status-pill={String(props.value)} data-tone={props.tone ?? 'neutral'}>
      {`${props.prefix ?? ''}${String(props.value)}`}
    </span>
  )
}

/** Builds a page containing a DataTable node with two columns. */
function makeTablePage(): IPage {
  const columns: readonly IColumn[] = [
    { field: 'id', header: 'ID', format: 'text' },
    { field: 'status', header: 'Status', format: 'text' }
  ]
  return {
    id: 'orders',
    path: 'pages/orders.json',
    root: {
      id: 'orders-table',
      part: 'shadcn:data-table',
      props: { columns }
    }
  }
}

describe('Custom DataTable column cell selection and live cellProps preview', () => {
  it('filters role:cell parts, configures format:custom + cellProps, and updates live preview', () => {
    /** Mixed catalog containing both normal parts and a `role: 'cell'` part. */
    const catalog: readonly ICellPartOption[] = [
      { id: 'shadcn:button', config: { props: { label: 'string' } } },
      {
        id: 'status-pill',
        config: { role: 'cell', props: { tone: 'string', prefix: 'string' } }
      }
    ]
    /** Cell-only options presented by the column editor. */
    const cellOptions = listCellParts(catalog)
    expect(cellOptions.map((c) => c.id)).toEqual(['status-pill'])

    // Reject selecting a non-cell part
    expect(() =>
      setColumnCustomCell({
        page: makeTablePage(),
        tableNodeId: 'orders-table',
        columnIndex: 1,
        cellPartId: 'shadcn:button',
        catalog
      })
    ).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.patchRejected
      })
    )

    // Configure column 1 (`status`) to use `status-pill` with initial `cellProps`
    const page1 = setColumnCustomCell({
      page: makeTablePage(),
      tableNodeId: 'orders-table',
      columnIndex: 1,
      cellPartId: 'status-pill',
      catalog,
      cellProps: { tone: 'emerald', prefix: 'STATE:' }
    })
    /** Updated column descriptor after initial custom cell selection. */
    const cols1 = (page1.root.props?.columns ?? []) as readonly IColumn[]
    const col1 = cols1[1]
    expect(col1.format).toBe('custom')
    expect(col1.cell).toBe('status-pill')
    expect(col1.cellProps).toEqual({ tone: 'emerald', prefix: 'STATE:' })

    const preview1 = renderToStaticMarkup(
      <StudioColumnEditor
        column={col1}
        availableCellIds={cellOptions.map((c) => c.id)}
        sampleRow={{ id: 'ORD-1', status: 'PAID' }}
        cellRenderers={{ 'status-pill': StatusPillCell }}
      />
    )
    expect(preview1).toContain('data-column-format="custom"')
    expect(preview1).toContain('data-status-pill="PAID"')
    expect(preview1).toContain('data-tone="emerald"')
    expect(preview1).toContain('STATE:PAID')

    // Updating `cellProps` immediately reflects in the live preview output
    const page2 = setColumnCustomCell({
      page: page1,
      tableNodeId: 'orders-table',
      columnIndex: 1,
      cellPartId: 'status-pill',
      catalog,
      cellProps: { tone: 'amber', prefix: 'LIVE:' }
    })
    const cols2 = (page2.root.props?.columns ?? []) as readonly IColumn[]
    const col2 = cols2[1]
    const preview2 = renderToStaticMarkup(
      <StudioColumnEditor
        column={col2}
        availableCellIds={cellOptions.map((c) => c.id)}
        sampleRow={{ id: 'ORD-1', status: 'PAID' }}
        cellRenderers={{ 'status-pill': StatusPillCell }}
      />
    )
    expect(preview2).toContain('data-tone="amber"')
    expect(preview2).toContain('LIVE:PAID')
  })
})
