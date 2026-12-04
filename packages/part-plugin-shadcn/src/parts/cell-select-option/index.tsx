/**
 * Cell select option part (`shadcn:cell-select-option`): one native option of the enclosing
 * `shadcn:cell-select`, showing `text` and picking `value`.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCellSelectOption`. */
type IShadcnCellSelectOptionProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCellSelectOption',
  props: { value: 'string', text: 'string', disabled: 'boolean', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:cell-select' }] },
    category: 'table-cell',
    title: { zh: '单元格选项', en: 'Cell option' },
    label: 'Cell option',
    description: {
      zh: '选择单元格下拉中的一个选项',
      en: 'One option of an editable select cell.'
    },
    examples: [
      {
        value: 'active',
        text: { zh: '启用', en: 'Active' },
        disabled: false,
        testId: 'shadcn-cell-select-option'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Native option showing `text`. */
export function ShadcnCellSelectOption(props: IShadcnCellSelectOptionProps) {
  return (
    <option
      value={props.value ?? ''}
      disabled={props.disabled}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </option>
  )
}
