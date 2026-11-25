/** Tree-shaken `@migaia/part-plugin-shadcn/code-block` component (`shadcn:code-block`). */
import type { ReactNode } from 'react'

/** Code block display component. */
export function CodeBlock(props: {
  readonly code?: string
  readonly language?: string
}): ReactNode {
  return (
    <pre data-slot="code-block" data-language={props.language}>
      <code>{props.code ?? ''}</code>
    </pre>
  )
}
