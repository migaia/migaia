/** Thin leaf form field (`console-auth-field`): 1 library component (`TianshuFormField`), 0 hooks. */
import { definePart } from '@migaia/part-host'
import { TianshuFormField } from '@migaia/part-plugin-shadcn'
import { buildAuthInputProps, type IAuthFieldProps } from '../helpers/part-props.ts'

export default definePart({
  component: 'ConsoleAuthField',
  escape: {
    reason:
      'wires a native input to its label, help and inline error through id, aria-invalid and aria-describedby',
    kind: 'primitive'
  },
  props: {
    fieldId: 'string',
    label: 'string',
    help: 'string',
    type: 'string',
    placeholder: 'string',
    value: 'string',
    error: 'string',
    disabled: 'boolean',
    mono: 'boolean',
    tabIndex: 'number',
    autoComplete: 'string',
    required: 'boolean',
    autoFocus: 'boolean'
  },
  events: ['change'],
  eventPayloads: { change: 'string' }
})

/** Pure field wrapper with red inline validation, `aria-invalid`, and `aria-describedby`. */
export function ConsoleAuthField(p: IAuthFieldProps) {
  const id = p.fieldId || undefined
  const errorId = id ? `${id}-error` : undefined
  const errorText = (p.error ?? '').trim()
  const invalid = errorText !== ''
  const inputProps = buildAuthInputProps(p, id, invalid, errorId)
  /**
   * Form field attributes: the input takes the field name; id and aria state are already set on the
   * input from `fieldId` and `error`, so the wrapper keeps only the rest.
   */
  const {
    name,
    id: _fieldId,
    'aria-invalid': _ariaInvalid,
    'aria-describedby': _ariaDescribedBy,
    'aria-required': _ariaRequired,
    ...wrapperAttrs
  } = (p.attrs ?? {}) as Readonly<Record<string, unknown>>
  return (
    <div {...wrapperAttrs} className={`mb-4 ${p.className ?? ''}`.trim()} style={p.style}>
      <TianshuFormField
        label={p.label ?? ''}
        help={p.help}
        htmlFor={id}
        error={invalid ? errorText : undefined}
        errorId={errorId}
      >
        <input
          {...inputProps}
          name={typeof name === 'string' ? name : undefined}
          onChange={(e) => p.onChange?.(e.target.value)}
        />
      </TianshuFormField>
    </div>
  )
}
