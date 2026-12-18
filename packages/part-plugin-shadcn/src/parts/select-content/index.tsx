/**
 * Shadcn select list part (`shadcn:select-content`): the popup list holding the select items
 * metadata composes inside it.
 */
import { useContext, type ReactNode } from 'react'
import { SelectContent } from '../../ui/select.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { SelectState } from '../../select-state.ts'

/** Props accepted by `ShadcnSelectContent`. */
type IShadcnSelectContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Select content', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:form'],
  component: 'ShadcnSelectContent',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:select', props: { value: '' } }] },
    category: 'form',
    title: { zh: '选项列表', en: 'Select content' },
    label: 'Select content',
    description: {
      zh: '打开选择时显示的选项列表',
      en: 'Popup list holding the select items.'
    },
    examples: [{ className: 'max-h-60', testId: 'shadcn-select-content' }],
    dropConstraints: { accepts: ['shadcn:select-item'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Radix select popup around the items metadata composes. While the select is closed it renders the
 * items bare, so only the chosen one shows its text in the trigger and no option is built.
 */
export function ShadcnSelectContent(props: IShadcnSelectContentProps) {
  /** State of the enclosing select. */
  const state = useContext(SelectState)
  if (!state.open) return <>{props.children}</>
  return (
    <SelectContent
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </SelectContent>
  )
}
