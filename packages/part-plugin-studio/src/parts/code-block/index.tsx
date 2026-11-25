/** Reusable read-only code preview panel (`studio:code-block`) for Tianshu Studio editors. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Props accepted by `StudioCodeBlock`. */
export type IStudioCodeBlockProps = IRootProps & {
  /** Optional header title or file path. */
  readonly title?: string
  /** Source text displayed inside the code block. */
  readonly code?: string
}

/** Renders a titled monospaced code block for metadata or generated TSX inspection. */
export function StudioCodeBlock({
  title,
  code = '',
  className,
  style,
  ...root
}: IStudioCodeBlockProps): ReactElement {
  return (
    <section {...root} className={className} style={style}>
      {title ? <header style={{ fontWeight: 600, marginBottom: 4 }}>{title}</header> : null}
      <pre style={{ margin: 0, overflow: 'auto', fontSize: 12 }}>
        <code>{code}</code>
      </pre>
    </section>
  )
}

export default definePart({
  component: 'StudioCodeBlock',
  props: {
    title: 'string',
    code: 'string'
  }
})
