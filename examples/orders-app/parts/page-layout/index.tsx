import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Page frame: heading, optional description, stacked content. */
export default definePart({
  component: 'PageLayout',
  props: { title: 'string', description: 'string' },
  container: true
})

/** Shadcn-styled page shell. */
export function PageLayout(
  props: { title?: string; description?: string; children?: ReactNode } & IRootProps
) {
  return (
    <main
      {...props.attrs}
      style={props.style}
      className="mx-auto flex max-w-5xl flex-col gap-4 p-6 font-sans"
    >
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{props.title}</h1>
        {props.description && <p className="text-sm text-muted-foreground">{props.description}</p>}
      </div>
      {props.children}
    </main>
  )
}
