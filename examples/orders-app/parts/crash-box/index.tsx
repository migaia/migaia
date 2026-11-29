import { definePart, type IRootProps } from '@migaia/part-host'

/** Controlled crash trigger part used to verify `shell:reset-boundary` recovery. */
export function CrashBox(
  props: { readonly shouldCrash?: boolean; readonly testId?: string } & IRootProps
) {
  if (props.shouldCrash) {
    throw new Error('Synthetic node crash for reset-boundary verification')
  }
  return (
    <div
      {...props.attrs}
      data-testid={props.testId ?? 'crash-box-ok'}
      className="rounded border px-3 py-2 text-xs"
    >
      Healthy child content
    </div>
  )
}

export default definePart({
  component: 'CrashBox',
  props: { shouldCrash: 'boolean', testId: 'string' },
  events: []
})
