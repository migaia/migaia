/**
 * Thin leaf multi-line code editor (`console-code-editor`): 1 library wrapper (`TianshuFormField`),
 * 0 hooks.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { TianshuFormField } from '@migaia/part-plugin-shadcn'

/** Props accepted by `ConsoleCodeEditor`. */
type IConsoleCodeEditorProps = {
  readonly fieldId?: string
  readonly label?: string
  readonly placeholder?: string
  readonly value?: string
  readonly error?: string
  readonly rows?: number
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  component: 'ConsoleCodeEditor',
  escape: {
    reason:
      'wires a native monospace textarea to its label and inline error through id, aria-invalid and aria-describedby',
    kind: 'primitive'
  },
  props: {
    fieldId: 'string',
    label: 'string',
    placeholder: 'string',
    value: 'string',
    error: 'string',
    rows: 'number'
  },
  events: ['change'],
  eventPayloads: { change: 'string' }
})

/** Multi-line monospace TypeScript code editor for `defineXXX(...)` metadata definitions. */
export function ConsoleCodeEditor(props: IConsoleCodeEditorProps) {
  const inputId = props.fieldId || undefined
  const errorId = inputId ? `${inputId}-error` : undefined
  const errorText = (props.error ?? '').trim()
  const invalid = errorText !== ''
  return (
    <div {...(props.attrs as object)} className={props.className} style={props.style}>
      <TianshuFormField
        label={props.label ?? ''}
        htmlFor={inputId}
        error={invalid ? errorText : undefined}
        errorId={errorId}
      >
        <textarea
          id={inputId}
          data-field-id={props.fieldId}
          className="ts-input console-code-textarea"
          rows={props.rows ?? 11}
          spellCheck={false}
          placeholder={props.placeholder}
          value={props.value ?? ''}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => props.onChange?.(e.target.value)}
        />
      </TianshuFormField>
    </div>
  )
}
