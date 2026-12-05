/** Top 44px studio toolbar container spanning all three workbench columns. */
import type { ReactNode } from 'react'
import { TianshuMark } from '@migaia/part-plugin-shadcn/tianshu'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  escape: {
    reason:
      'one header element of the editor chrome that carries the brand mark before its children',
    kind: 'primitive'
  },
  examples: [{}],
  library: 'studio',
  component: 'StudioToolbar',
  container: true,
  props: {},
  events: []
})

/** Normative 48px 天枢 editor top bar with brand mark. */
export function StudioToolbar(props: { readonly children?: ReactNode } & IRootProps) {
  return (
    <header
      {...(props.attrs as object)}
      style={props.style}
      className={
        props.className ??
        'col-span-3 flex h-12 items-center gap-3 overflow-hidden border-b border-border bg-sidebar px-4 text-xs'
      }
    >
      <TianshuMark size={18} />
      {props.children}
    </header>
  )
}
