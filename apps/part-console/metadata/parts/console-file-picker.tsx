/** Thin leaf file field (`console-file-picker`): a labelled native file input that emits the File. */
import { definePart } from '@migaia/part-host'
import { TianshuFormField } from '@migaia/part-plugin-shadcn'
import { buildFileInputProps, type IFilePickerProps } from '../helpers/part-props.ts'

export default definePart({
  component: 'ConsoleFilePicker',
  escape: {
    reason:
      'reads the browser File from a native file input and wires its label and inline error through id and aria-describedby',
    kind: 'primitive'
  },
  props: {
    fieldId: 'string',
    label: 'string',
    help: 'string',
    accept: 'string',
    error: 'string',
    disabled: 'boolean',
    required: 'boolean'
  },
  events: ['change'],
  eventPayloads: {
    change: { type: 'any', reason: 'a browser File object, kept in a UI store until upload' }
  }
})

/** Pure file field with label, help and inline error. */
export function ConsoleFilePicker(p: IFilePickerProps) {
  /** Id of the inline error text, which the input names in `aria-describedby`. */
  const errorId = p.fieldId ? `${p.fieldId}-error` : undefined
  /** Error text to show, trimmed; empty means no error. */
  const errorText = (p.error ?? '').trim()
  /** Whether the field shows an error. */
  const invalid = errorText !== ''
  return (
    <div {...(p.attrs as object)} className={`mb-4 ${p.className ?? ''}`.trim()} style={p.style}>
      <TianshuFormField
        label={p.label ?? ''}
        help={p.help}
        htmlFor={p.fieldId || undefined}
        error={invalid ? errorText : undefined}
        errorId={errorId}
      >
        <input {...buildFileInputProps(p, invalid, errorId)} />
      </TianshuFormField>
    </div>
  )
}
