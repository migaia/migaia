/** Reusable material library browser (`studio:library-browser`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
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

/** Single material row rendered inside `WorkbenchLibraryBrowser`. */
function MaterialBrowserRow(props: {
  readonly item: IWorkbenchMaterialItem
  readonly onSelectMaterial?: (detail: { readonly id: string }) => void
}): ReactElement {
  return (
    <li>
      <Button
        type="button"
        variant="ghost"
        onClick={() => props.onSelectMaterial?.({ id: props.item.id })}
        style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', padding: 8 }}
      >
        {props.item.title ? (
          <strong>{props.item.title}</strong>
        ) : (
          <code className="font-mono font-semibold">{props.item.id}</code>
        )}
        {props.item.library ? <span style={{ marginLeft: 8 }}>{props.item.library}</span> : null}
        {props.item.status ? <span style={{ marginLeft: 8 }}>{props.item.status}</span> : null}
      </Button>
    </li>
  )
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
            <MaterialBrowserRow key={item.id} item={item} onSelectMaterial={onSelectMaterial} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default definePart({
  examples: [{ items: [{ id: 'button', title: 'Button' }], query: '' }],
  component: 'WorkbenchLibraryBrowser',
  props: {
    items: 'array',
    query: 'string'
  },
  events: ['selectMaterial']
})
