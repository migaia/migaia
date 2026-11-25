/**
 * Monospace code / JSON / Graph output card (`studio:code-block`).
 */
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  library: 'studio',
  component: 'StudioCodeBlock',
  props: {
    title: 'string',
    code: 'string'
  },
  events: []
})

/** Monospace code viewer block. */
export function StudioCodeBlock(props: { readonly title?: string; readonly code?: string } & IRootProps) {
  return (
    <Card
      {...(props.attrs as object)}
      style={props.style}
      className={`min-w-0 max-w-full gap-2 overflow-hidden py-2.5 ${props.className ?? ''}`}
    >
      {props.title ? (
        <CardHeader className="px-3 py-0">
          <CardTitle className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {props.title}
          </CardTitle>
        </CardHeader>
      ) : null}
      <CardContent className="min-w-0 px-3 py-0">
        <pre className="max-h-72 w-full overflow-auto rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed text-foreground">
          {props.code ?? ''}
        </pre>
      </CardContent>
    </Card>
  )
}
