/**
 * Browser rendering test verifying `DataTable` custom `cells` rendering in
 * `@migaia/part-plugin-shadcn`.
 */
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { DataTable, type IDataTableCellProps } from '../src/runtime-entry.ts'

/** Active React root disposed after each test. */
let activeRoot: Root | undefined
/** Active DOM container removed after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for React 19 concurrent render commit. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25))
}

/** Custom status pill cell component. */
function StatusPillCell(props: IDataTableCellProps): ReactNode {
  return (
    <span data-cell-role="status-pill" data-row-id={String(props.row.id ?? '')}>
      {String(props.value ?? '').toUpperCase()}
    </span>
  )
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-shadcn DataTable custom cells', () => {
  it('renders custom cell components by column index while falling back to plain text', async () => {
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    activeRoot.render(
      <DataTable
        columns={[
          { field: 'name', header: 'Name' },
          { field: 'status', header: 'Status' }
        ]}
        rows={[{ id: 'r1', name: 'Release 1', status: 'active' }]}
        cells={{ 1: StatusPillCell }}
      />
    )
    await flushDom()

    /** Custom cell element rendered for column 1. */
    const pill = activeHost.querySelector('[data-cell-role="status-pill"]') as HTMLElement
    expect(pill).not.toBeNull()
    expect(pill.textContent).toBe('ACTIVE')
    expect(pill.getAttribute('data-row-id')).toBe('r1')
    expect(activeHost.textContent).toContain('Release 1')
  })
})
