/** Monospace code / JSON / Graph output card (`studio:code-block`). */
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  escape: {
    reason: 'one card around a scrolling pre element that keeps the code whitespace as written',
    kind: 'primitive'
  },
  examples: [{ title: 'Source', code: 'export default {}', testId: 'code-block' }],
  library: 'studio',
  component: 'StudioCodeBlock',
  props: {
    title: 'string',
    code: 'string',
    testId: 'string'
  },
  events: []
})

/** Monospace code viewer card with its title. */
export function StudioCodeBlock(
  props: { readonly title?: string; readonly code?: string; readonly testId?: string } & IRootProps
) {
  return (
    <Card
      data-testid={props.testId}
      {...(props.attrs as object)}
      style={props.style}
      className={`w-full min-w-0 max-w-full gap-2 overflow-hidden py-2.5 ${props.className ?? ''}`}
    >
      <CardHeader className="min-w-0 px-3 py-0">
        <CardTitle className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {props.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="w-full min-w-0 max-w-full overflow-hidden px-3 py-0">
        <pre className="max-h-72 w-0 min-w-full max-w-full overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed text-foreground">
          {props.code ?? ''}
        </pre>
      </CardContent>
    </Card>
  )
}

/** Exported props type alias for StudioCodeBlock. */
export type IStudioCodeBlockProps = Parameters<typeof StudioCodeBlock>[0]
