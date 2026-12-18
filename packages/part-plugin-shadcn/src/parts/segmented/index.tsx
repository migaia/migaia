/**
 * Shadcn segmented control part (`shadcn:segmented`): a compact group of toggle buttons where one
 * is pressed. Metadata composes one `shadcn:segment` per option, usually from a template over the
 * option rows; a pressed segment reports its value on `change`, which metadata writes back to the
 * bound store.
 */
import { useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { SegmentedScope, type ISegmentedScope } from '../../segmented-scope.ts'

/** Props accepted by `ShadcnSegmented`. */
type IShadcnSegmentedProps = {
  readonly value?: string
  readonly ariaLabel?: string
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:editor-bar'],
  component: 'ShadcnSegmented',
  container: true,
  props: { value: 'string', ariaLabel: 'string', className: 'string', testId: 'string' },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '分段控件', en: 'Segmented control' },
    label: 'Segmented control',
    description: {
      zh: '一组紧凑的切换按钮，按下某段时上报它的值',
      en: 'Compact toggle group reporting the pressed segment value on change.'
    },
    examples: [
      {
        value: 'grid',
        ariaLabel: { zh: '视图', en: 'View' },
        className: 'w-fit',
        testId: 'shadcn-segmented'
      }
    ],
    dropConstraints: { accepts: ['shadcn:segment'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Group sharing the selected value and the change reporter with its composed segments. */
export function ShadcnSegmented(props: IShadcnSegmentedProps) {
  /** Scope for segments; rebuilt when the value or the listener changes. */
  const scope = useMemo<ISegmentedScope>(
    () => ({ value: props.value ?? '', pick: (value) => props.onChange?.(value) }),
    [props.value, props.onChange]
  )
  return (
    <SegmentedScope.Provider value={scope}>
      <div
        role="group"
        aria-label={props.ariaLabel}
        data-slot="segmented"
        className={`ts-seg-ctl ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </SegmentedScope.Provider>
  )
}
