/**
 * Template-node navigation banner (`studio:template-banner`): shown in the inspector when editing a
 * node inside a DataTable column template, with a button to jump back to the table.
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioTemplateBanner`. */
type ITemplateBannerProps = {
  readonly ownerTableId?: string
  readonly hintLabel?: string
  readonly backLabel?: string
  readonly onSelectNode?: (detail: { id: string; scroll: boolean }) => void
} & IRootProps

export default definePart({
  escape: {
    reason:
      'one banner element naming the table whose column template is being edited, with a button back to it',
    kind: 'primitive'
  },
  examples: [{ ownerTableId: 'orders-table', hintLabel: 'Template inside', backLabel: 'Back' }],
  library: 'studio',
  component: 'StudioTemplateBanner',
  props: {
    ownerTableId: 'string',
    hintLabel: 'string',
    backLabel: 'string'
  },
  events: ['selectNode'],
  eventPayloads: { selectNode: 'studio-action' }
})

/** Banner indicating active column template editing with quick navigation back to the owning table. */
export function StudioTemplateBanner(props: ITemplateBannerProps) {
  if (!props.ownerTableId) return null
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs"
    >
      <span className="text-[11px]">
        {props.hintLabel} <code className="font-mono font-semibold">{props.ownerTableId}</code>
      </span>
      <Button
        variant="outline"
        size="xs"
        onClick={() => props.onSelectNode?.({ id: props.ownerTableId!, scroll: true })}
      >
        {props.backLabel}
      </Button>
    </div>
  )
}
