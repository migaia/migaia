/** Tree-shaken `@migaia/part-plugin-shadcn/command` component (`shadcn:command`). */
import type { ReactNode } from 'react'

/** Command palette container component. */
export function Command(props: {
  readonly placeholder?: string
  readonly children?: ReactNode
}): ReactNode {
  return (
    <div data-slot="command" data-placeholder={props.placeholder}>
      {props.children}
    </div>
  )
}
