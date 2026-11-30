/** Reusable delivery environment pipeline part (`studio:release-pipeline`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import type { ReactElement } from 'react'

/** One delivery environment channel (`dev`, `staging`, `prod`) rendered in the pipeline. */
export type IWorkbenchReleaseChannel = {
  readonly env: string
  readonly buildId?: string
  readonly status?: string
}

/** Props accepted by `WorkbenchReleasePipeline`. */
export type IWorkbenchReleasePipelineProps = IRootProps & {
  /** Environment channels in promotion order. */
  readonly channels?: readonly IWorkbenchReleaseChannel[]
  /** Callback fired when promote or rollback is triggered on a channel. */
  readonly onReleaseAction?: (detail: { readonly env: string; readonly action: string }) => void
}

/** Single channel card rendered inside `WorkbenchReleasePipeline`. */
function ReleaseChannelCard(props: {
  readonly channel: IWorkbenchReleaseChannel
  readonly onReleaseAction?: (detail: { readonly env: string; readonly action: string }) => void
}): ReactElement {
  return (
    <article style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, minWidth: 160 }}>
      <strong>{props.channel.env}</strong>
      <div style={{ fontSize: 12, opacity: 0.75 }}>{props.channel.buildId ?? 'none'}</div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => props.onReleaseAction?.({ env: props.channel.env, action: 'promote' })}
        >
          Promote
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => props.onReleaseAction?.({ env: props.channel.env, action: 'rollback' })}
        >
          Rollback
        </Button>
      </div>
    </article>
  )
}

/** Renders delivery channels with promote and rollback triggers. */
export function WorkbenchReleasePipeline({
  channels = [],
  onReleaseAction,
  className,
  style,
  ...root
}: IWorkbenchReleasePipelineProps): ReactElement {
  return (
    <div {...root} className={className} style={{ display: 'flex', gap: 12, ...style }}>
      {channels.map((channel) => (
        <ReleaseChannelCard key={channel.env} channel={channel} onReleaseAction={onReleaseAction} />
      ))}
    </div>
  )
}

export default definePart({
  examples: [{ channels: [{ env: 'staging', status: 'ready' }] }],
  component: 'WorkbenchReleasePipeline',
  props: {
    channels: 'array'
  },
  events: ['releaseAction']
})
