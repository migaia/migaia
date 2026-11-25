/** Reusable material library browser (`workbench:library-browser`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Summary entry of one material item shown in `WorkbenchLibraryBrowser`. */
export type IWorkbenchMaterialItem = {
  readonly id: string
  readonly library?: string
  readonly title?: string
  readonly status?: string
}

/** Props accepted by `WorkbenchLibraryBrowser`. */
export type IWorkbenchLibraryBrowserProps = IRootProps & {
  /** Material items to list. */
  readonly items?: readonly IWorkbenchMaterialItem[]
  /** Active search filter string. */
  readonly query?: string
  /** Callback fired when a material card is selected. */
  readonly onSelectMaterial?: (detail: { readonly id: string }) => void
}

/** Renders a filterable list of registered material definitions. */
export function WorkbenchLibraryBrowser({
  items = [],
  query = '',
  onSelectMaterial,
  className,
  style,
  ...root
}: IWorkbenchLibraryBrowserProps): ReactElement {
  /** Lower-cased search substring for O(n) filtering. */
  const needle = query.trim().toLowerCase()
  /** Filtered list of materials matching `query`. */
  const visible =
    needle === ''
      ? items
      : items.filter(
          (item) =>
            item.id.toLowerCase().includes(needle) ||
            (item.title ?? '').toLowerCase().includes(needle) ||
            (item.library ?? '').toLowerCase().includes(needle)
        )
  return (
    <section {...root} className={className} style={style}>
      {visible.length === 0 ? (
        <p style={{ margin: 0, opacity: 0.7 }}>No materials found</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
          {visible.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelectMaterial?.({ id: item.id })}
                style={{ width: '100%', textAlign: 'left', padding: 8 }}
              >
                <strong>{item.title ?? item.id}</strong>
                {item.library ? <span style={{ marginLeft: 8 }}>{item.library}</span> : null}
                {item.status ? <span style={{ marginLeft: 8 }}>{item.status}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default definePart({
  component: 'WorkbenchLibraryBrowser',
  props: {
    items: 'array',
    query: 'string'
  },
  events: ['selectMaterial']
})
