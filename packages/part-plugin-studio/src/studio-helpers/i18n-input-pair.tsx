/**
 * Side-by-side bilingual (`zh` / `en`) message editor input pair used by both Content text props
 * (`text-i18n-zh` / `text-i18n-en`) and Accessibility `aria-label` (`aria-label-zh` /
 * `aria-label-en`). Commits both locales via `set-i18n-text` on blur or Enter without clobbering
 * active edits in the sibling field.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { normalizeUiLocale } from '@migaia/part-host'
import { studioMessages } from './messages.ts'

/** Props accepted by `I18nInputPair`. */
export type II18nInputPairProps = {
  /** Selected node id (resets local drafts whenever selection changes). */
  readonly nodeId?: string
  /** Optional input id attached to the primary zh input for label association. */
  readonly id?: string
  /** Current Chinese catalog value; undefined while it is not known yet (the draft is kept). */
  readonly zh: string | undefined
  /** Current English catalog value; undefined while it is not known yet (the draft is kept). */
  readonly en: string | undefined
  /** Optional existing `$t` key shown as a subtle monospace hint. */
  readonly refKey?: string
  /** `data-testid` applied to the zh `<Input>`. */
  readonly zhTestId: string
  /** `data-testid` applied to the en `<Input>`. */
  readonly enTestId: string
  /** Active studio UI locale. */
  readonly locale?: string
  /** True when the project is read-only. */
  readonly readOnly?: boolean
  /** Commits updated `{ zh, en }` values on blur or Enter. */
  readonly onCommit: (values: { readonly zh: string; readonly en: string }) => void
}

/** Commits updated bilingual draft values when either locale differs from the last committed pair. */
function commitI18nDraft(
  readOnly: boolean,
  zhRef: { readonly current: string },
  enRef: { readonly current: string },
  committedRef: { current: { readonly zh: string; readonly en: string } },
  onCommit: (values: { readonly zh: string; readonly en: string }) => void
): void {
  if (readOnly) return
  const nextZh = zhRef.current
  const nextEn = enRef.current
  if (nextZh === committedRef.current.zh && nextEn === committedRef.current.en) return
  committedRef.current = { zh: nextZh, en: nextEn }
  onCommit({ zh: nextZh, en: nextEn })
}

/**
 * Returns the draft one locale field shows after its catalog value changed. The field being edited
 * keeps its draft, and so does every field while the catalog value is unknown (`undefined`): right
 * after the first commit the text becomes a message reference whose catalog value loads later, and
 * clearing the draft then would commit an empty value with the next edit.
 */
export function syncI18nDraft(
  propValue: string | undefined,
  draft: string,
  focused: boolean
): string {
  return focused || propValue === undefined ? draft : propValue
}

/** Side-by-side zh/en text inputs committing message catalog updates without literal writes. */
export function I18nInputPair(props: II18nInputPairProps): ReactElement {
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const readOnly = Boolean(props.readOnly)
  /** Local draft for Chinese text. */
  const [draftZh, setDraftZh] = useState(props.zh ?? '')
  /** Local draft for English text. */
  const [draftEn, setDraftEn] = useState(props.en ?? '')
  /** Latest draft values tracked via refs so blur commits always carry both fields. */
  const zhRef = useRef(props.zh ?? '')
  const enRef = useRef(props.en ?? '')
  /** Tracks which input is actively focused so external state refreshes do not wipe typing. */
  const focusRef = useRef<'zh' | 'en' | null>(null)
  /** Tracks last committed pair so unmodified blurs do not fire redundant edit commands. */
  const committedRef = useRef({ zh: props.zh ?? '', en: props.en ?? '' })
  useEffect(() => {
    zhRef.current = syncI18nDraft(props.zh, zhRef.current, focusRef.current === 'zh')
    setDraftZh(zhRef.current)
    if (props.zh !== undefined) committedRef.current = { ...committedRef.current, zh: props.zh }
  }, [props.nodeId, props.zh])
  useEffect(() => {
    enRef.current = syncI18nDraft(props.en, enRef.current, focusRef.current === 'en')
    setDraftEn(enRef.current)
    if (props.en !== undefined) committedRef.current = { ...committedRef.current, en: props.en }
  }, [props.nodeId, props.en])

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[10px] text-muted-foreground">{catalog.i18nZhLabel}</span>
          <Input
            id={props.id}
            data-testid={props.zhTestId}
            aria-label={catalog.i18nZhLabel}
            disabled={readOnly}
            readOnly={readOnly}
            value={draftZh}
            placeholder={catalog.i18nZhPlaceholder}
            onFocus={() => {
              focusRef.current = 'zh'
            }}
            onChange={(e) => {
              if (readOnly) return
              const val = e.target.value
              zhRef.current = val
              setDraftZh(val)
            }}
            onBlur={() => {
              if (focusRef.current === 'zh') focusRef.current = null
              commitI18nDraft(readOnly, zhRef, enRef, committedRef, props.onCommit)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitI18nDraft(readOnly, zhRef, enRef, committedRef, props.onCommit)
              }
            }}
            className="h-7 min-w-0 px-2 text-xs"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[10px] text-muted-foreground">{catalog.i18nEnLabel}</span>
          <Input
            data-testid={props.enTestId}
            aria-label={catalog.i18nEnLabel}
            disabled={readOnly}
            readOnly={readOnly}
            value={draftEn}
            placeholder={catalog.i18nEnPlaceholder}
            onFocus={() => {
              focusRef.current = 'en'
            }}
            onChange={(e) => {
              if (readOnly) return
              const val = e.target.value
              enRef.current = val
              setDraftEn(val)
            }}
            onBlur={() => {
              if (focusRef.current === 'en') focusRef.current = null
              commitI18nDraft(readOnly, zhRef, enRef, committedRef, props.onCommit)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitI18nDraft(readOnly, zhRef, enRef, committedRef, props.onCommit)
              }
            }}
            className="h-7 min-w-0 px-2 text-xs"
          />
        </div>
      </div>
      {props.refKey ? (
        <code className="truncate font-mono text-[10px] text-muted-foreground">
          {`$t:${props.refKey}`}
        </code>
      ) : null}
    </div>
  )
}
