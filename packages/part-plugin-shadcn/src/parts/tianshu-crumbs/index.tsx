/**
 * Atomic Tianshu breadcrumb trail (`shadcn:tianshu-crumbs`): Renders the top-left header navigation
 * path with active dot indicator.
 */
import { Fragment } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import type { ITianshuCrumb } from '../../tianshu/types.ts'

/** Props accepted by `TianshuCrumbsPart`. */
type ITianshuCrumbsPartProps = {
  readonly items?: readonly ITianshuCrumb[]
  readonly ariaLabel?: string
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuCrumbsPart',
  props: {
    items: 'array',
    ariaLabel: 'string'
  },
  events: [],
  editor: {
    examples: [{ items: [{ label: 'Acme' }, { label: 'Orders' }] }],
    category: 'navigation',
    label: 'TianshuCrumbs',
    description: 'Compact breadcrumb trail with active amber dot indicator.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Atomic breadcrumb navigation trail. */
export function TianshuCrumbsPart(props: ITianshuCrumbsPartProps) {
  const items = Array.isArray(props.items) ? props.items : []
  return (
    <nav
      {...(props.attrs as object)}
      style={props.style}
      className={props.className ? `ts-crumbs ${props.className}` : 'ts-crumbs'}
      aria-label={props.ariaLabel ?? 'Breadcrumb'}
    >
      {items.map((item, idx) => (
        <Fragment key={item.id}>
          {idx > 0 ? <span className="ts-link" aria-hidden="true" /> : null}
          {item.href !== undefined ? (
            <a
              href={item.href}
              className={item.current ? 'ts-seg ts-seg-cur' : 'ts-seg'}
              aria-current={item.current ? 'page' : undefined}
              onClick={(ev) => {
                if (item.onClick !== undefined) {
                  ev.preventDefault()
                  item.onClick()
                }
              }}
            >
              {item.current ? <span className="ts-dot" aria-hidden="true" /> : null}
              <span>{item.label}</span>
            </a>
          ) : (
            <span
              className={item.current ? 'ts-seg ts-seg-cur' : 'ts-seg'}
              aria-current={item.current ? 'page' : undefined}
            >
              {item.current ? <span className="ts-dot" aria-hidden="true" /> : null}
              <span>{item.label}</span>
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  )
}
