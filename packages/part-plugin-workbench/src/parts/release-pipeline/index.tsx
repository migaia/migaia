/** Reusable delivery environment pipeline part (`workbench:release-pipeline`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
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
        <article
          key={channel.env}
          style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, minWidth: 160 }}
        >
          <strong>{channel.env}</strong>
          <div style={{ fontSize: 12, opacity: 0.75 }}>{channel.buildId ?? 'none'}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button
              type="button"
              onClick={() => onReleaseAction?.({ env: channel.env, action: 'promote' })}
            >
              Promote
            </button>
            <button
              type="button"
              onClick={() => onReleaseAction?.({ env: channel.env, action: 'rollback' })}
            >
              Rollback
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}

export default definePart({
  component: 'WorkbenchReleasePipeline',
  props: {
    channels: 'array'
  },
  events: ['releaseAction']
})
