/** Monospace code / JSON / Graph output card (`studio:code-block`). */
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  examples: [{ title: 'code-block' }],
  library: 'studio',
  component: 'StudioCodeBlock',
  props: {
    title: 'string',
    code: 'string',
    testId: 'string'
  },
  events: []
})

/** Monospace code viewer block. */
export function StudioCodeBlock(
  props: { readonly title?: string; readonly code?: string; readonly testId?: string } & IRootProps
) {
  /** Optional explicit `data-testid` applied to the code block card. */
  const testAttr = props.testId ? { 'data-testid': props.testId } : undefined
  return (
    <Card
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`w-full min-w-0 max-w-full gap-2 overflow-hidden py-2.5 ${props.className ?? ''}`}
    >
      {props.title ? (
        <CardHeader className="min-w-0 px-3 py-0">
          <CardTitle className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {props.title}
          </CardTitle>
        </CardHeader>
      ) : null}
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
