/**
 * Labelled input that commits its text when it loses focus or on Enter, as one edit. It shows the
 * committed value again whenever that value changes (another region selected, or the engine moved
 * the region).
 */
import type { ReactElement } from 'react'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'

/** Props of `CommitInput`. */
export type ICommitInputProps = {
  readonly testId: string
  readonly label: string
  readonly value: string
  readonly type?: 'text' | 'number'
  readonly readOnly?: boolean
  readonly onCommit: (text: string) => void
}

/** Input committing on blur or Enter; re-mounted by its value so it always shows the stored text. */
export function CommitInput(props: ICommitInputProps): ReactElement {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="truncate text-[10px] text-muted-foreground">{props.label}</span>
      <Input
        key={props.value}
        data-testid={props.testId}
        type={props.type ?? 'text'}
        defaultValue={props.value}
        disabled={props.readOnly}
        className="h-7 min-w-0 px-2 text-xs"
        onBlur={(event) => {
          if (event.currentTarget.value !== props.value) props.onCommit(event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}
