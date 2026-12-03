/**
 * Save-as-fragment dialog (`data-testid="fragment-save-dialog"`, `role="dialog"`): the fragment's
 * Chinese and English names and its id, slugged from the English name until the user edits it.
 * Confirm is enabled once both names are filled and the id is a valid unit id.
 */
import { useState, type ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  fragmentDraftReady,
  nextFragmentDraft,
  type IFragmentDraft,
  type IFragmentDraftField
} from './fragments.ts'
import type { studioMessages } from './messages.ts'

/** Props accepted by `FragmentSaveDialog`. */
export type IFragmentSaveDialogProps = {
  /** Active studio message catalog. */
  readonly msg: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  /** Called with the fragment id and its title when the user confirms. */
  readonly onConfirm: (
    fragmentId: string,
    title: { readonly zh: string; readonly en: string }
  ) => void
  /** Called when the user cancels. */
  readonly onCancel: () => void
  /** `popover` (default) floats below its anchor; `inline` fills its container, as in a menu. */
  readonly placement?: 'popover' | 'inline'
}

/** Empty draft the dialog opens with. */
const EMPTY_DRAFT: IFragmentDraft = { zh: '', en: '', id: '', idEdited: false }

/** Props of one labelled field of the dialog. */
type IDraftFieldProps = {
  readonly field: IFragmentDraftField
  readonly label: string
  readonly value: string
  readonly testId: string
  readonly mono?: boolean
  readonly onChange: (field: IFragmentDraftField, value: string) => void
}

/** One labelled input of the dialog. */
function DraftField(props: IDraftFieldProps): ReactElement {
  /** Element id linking the label to the input. */
  const inputId = `fragment-save-${props.field}`
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-[11px] font-medium text-muted-foreground">
        {props.label}
      </label>
      <Input
        id={inputId}
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => props.onChange(props.field, e.currentTarget.value)}
        className={props.mono === true ? 'h-8 font-mono text-xs' : 'h-8 text-xs'}
      />
    </div>
  )
}

/** Inline dialog that names a new fragment. */
export function FragmentSaveDialog(props: IFragmentSaveDialogProps): ReactElement {
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  return (
    <div
      role="dialog"
      aria-label={props.msg.fragmentSaveTitle}
      data-testid="fragment-save-dialog"
      className={
        props.placement === 'inline'
          ? 'flex w-72 flex-col gap-2.5 p-2 text-xs text-popover-foreground'
          : 'absolute right-0 top-8 z-50 flex w-72 flex-col gap-2.5 rounded-lg border border-border bg-popover p-3 text-xs text-popover-foreground shadow-lg'
      }
    >
      <div className="font-semibold text-foreground">{props.msg.fragmentSaveTitle}</div>
      <DraftField
        field="zh"
        label={props.msg.fragmentNameZh}
        value={draft.zh}
        testId="fragment-name-zh"
        onChange={(field, value) => setDraft(nextFragmentDraft(draft, field, value))}
      />
      <DraftField
        field="en"
        label={props.msg.fragmentNameEn}
        value={draft.en}
        testId="fragment-name-en"
        onChange={(field, value) => setDraft(nextFragmentDraft(draft, field, value))}
      />
      <DraftField
        field="id"
        label={props.msg.fragmentIdLabel}
        value={draft.id}
        testId="fragment-id"
        mono
        onChange={(field, value) => setDraft(nextFragmentDraft(draft, field, value))}
      />
      <p className="text-[10px] text-muted-foreground">{props.msg.fragmentIdHint}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" size="xs" variant="outline" onClick={props.onCancel}>
          {props.msg.fragmentSaveCancel}
        </Button>
        <Button
          type="button"
          size="xs"
          data-testid="fragment-save-confirm"
          disabled={!fragmentDraftReady(draft)}
          onClick={() => props.onConfirm(draft.id, { zh: draft.zh.trim(), en: draft.en.trim() })}
        >
          {props.msg.fragmentSaveConfirm}
        </Button>
      </div>
    </div>
  )
}
