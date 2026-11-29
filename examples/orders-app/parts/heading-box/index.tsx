import { definePart, type IRootProps } from '@migaia/part-host'

/**
 * Props accepted by `HeadingBox`, rendering a semantic heading with an explicit DOM `id` for
 * `aria-labelledby`.
 */
type IHeadingBoxProps = {
  readonly id?: string
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  component: 'HeadingBox',
  props: {
    id: 'string',
    text: 'string',
    testId: 'string'
  },
  events: []
})

/** Accessible `<h2>` heading part forwarding `id` and `data-testid` for `aria-labelledby` targets. */
export function HeadingBox(props: IHeadingBoxProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <h2
      id={props.id}
      className={`text-base font-semibold tracking-tight text-foreground ${props.className ?? ''}`}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {props.text ?? ''}
    </h2>
  )
}
