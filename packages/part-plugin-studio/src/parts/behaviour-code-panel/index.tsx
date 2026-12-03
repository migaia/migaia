/**
 * Inline behaviour code panel (`studio:behaviour-code-panel`, `data-testid="behaviour-code"`): one
 * unit's whole source in a monospace textarea with a line-number gutter, its project-relative path,
 * the generated context type of the unit and a VS Code link to its `run` line. Tab indents by two
 * spaces. Save emits the edited source; revert drops the edits. A refused save is shown in the UI
 * language with its line, and the edited text stays in the editor.
 */
import { useState, type KeyboardEvent, type ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import {
  behaviourErrorText,
  insertIndent,
  type IBehaviourError
} from '../../studio-helpers/behaviour-code.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Props accepted by `StudioBehaviourCodePanel`. */
export type IStudioBehaviourCodePanelProps = {
  readonly unitKind?: string
  readonly unitId?: string
  /** Localized title of the unit, used as the editor's accessible name. */
  readonly unitLabel?: string
  /** Unit file relative to the project root. */
  readonly path?: string
  /** Saved source of the unit. */
  readonly source?: string
  /** Generated context type of the unit; empty when it has none. */
  readonly types?: string
  /** VS Code link to the unit's `run` line. */
  readonly sourceUrl?: string
  /** Refusal of the last save or read; null or absent when there is none. */
  readonly error?: IBehaviourError | null
  readonly locale?: string
  readonly readOnly?: boolean
  /** Called with the edited source when the user saves. */
  readonly onSave?: (detail: { readonly source: string }) => void
  /** Called when the user drops the edits. */
  readonly onRevert?: () => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioBehaviourCodePanel',
  examples: [{ unitKind: 'effect', unitId: 'load', path: 'effects/load.ts', source: '' }],
  props: {
    unitKind: 'string',
    unitId: 'string',
    unitLabel: 'string',
    path: 'string',
    source: 'string',
    types: 'string',
    sourceUrl: 'string',
    error: 'object',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['save', 'revert'],
  eventPayloads: { save: 'studio-action', revert: 'studio-action' }
})

/** Props of the source editor with its gutter. */
type ISourceEditorProps = {
  readonly value: string
  readonly label: string
  readonly readOnly: boolean
  readonly onChange: (value: string) => void
}

/** Replaces the selection with two spaces on Tab, keeping focus in the editor. */
function indentOnTab(event: KeyboardEvent<HTMLTextAreaElement>, onChange: (v: string) => void) {
  if (event.key !== 'Tab' || event.shiftKey) return
  event.preventDefault()
  /** Editor element. */
  const area = event.currentTarget
  /** Text and caret after the indent. */
  const next = insertIndent(area.value, area.selectionStart, area.selectionEnd)
  onChange(next.value)
  // The controlled value re-renders after this handler; place the caret on the next frame.
  requestAnimationFrame(() => area.setSelectionRange(next.caret, next.caret))
}

/** Monospace textarea with one gutter number per source line. */
function SourceEditor(props: ISourceEditorProps): ReactElement {
  /** Line numbers of the source, 1-based. */
  const lines: number[] = []
  /** Number of lines: one more than the number of line breaks. */
  let count = 1
  for (let i = 0; i < props.value.length; i += 1) if (props.value.charCodeAt(i) === 10) count += 1
  for (let n = 1; n <= count; n += 1) lines.push(n)
  return (
    <div className="flex max-h-[420px] min-h-[220px] overflow-auto rounded border border-border bg-[var(--surface-1)] font-mono text-[11px] leading-[18px]">
      <div
        aria-hidden="true"
        data-testid="behaviour-code-gutter"
        className="select-none border-r border-border px-2 py-1.5 text-right text-muted-foreground"
      >
        {lines.map((n) => (
          <div key={n} data-line={n}>
            {n}
          </div>
        ))}
      </div>
      <textarea
        data-testid="behaviour-code-editor"
        aria-label={props.label}
        spellCheck={false}
        readOnly={props.readOnly}
        value={props.value}
        rows={count}
        wrap="off"
        className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 outline-none"
        onChange={(e) => props.onChange(e.currentTarget.value)}
        onKeyDown={(e) => indentOnTab(e, props.onChange)}
      />
    </div>
  )
}

/** Panel body for one unit; keyed by unit and saved source, so a new load resets the edits. */
function BehaviourCodeBody(props: IStudioBehaviourCodePanelProps): ReactElement {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Saved source. */
  const source = props.source ?? ''
  const [draft, setDraft] = useState(source)
  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      data-testid="behaviour-code"
      className="flex min-w-0 flex-col gap-2"
    >
      <header className="flex min-w-0 items-center gap-2">
        <span className="text-xs font-medium">{t.behaviourTitle}</span>
        <code data-testid="behaviour-code-path" className="min-w-0 flex-1 truncate text-[11px]">
          {props.path ?? ''}
        </code>
        <a
          data-testid="behaviour-open-vscode"
          href={props.sourceUrl}
          className="shrink-0 text-[11px] text-primary underline-offset-2 hover:underline"
        >
          {t.behaviourOpenVscode}
        </a>
      </header>
      <div className="flex flex-col gap-0.5">
        <span className="text-[10px] text-muted-foreground">{t.behaviourTypes}</span>
        <pre
          data-testid="behaviour-code-types"
          className="max-h-24 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-1.5 font-mono text-[10px]"
        >
          {props.types ?? ''}
        </pre>
      </div>
      <SourceEditor
        value={draft}
        label={props.unitLabel ?? props.unitId ?? ''}
        readOnly={Boolean(props.readOnly)}
        onChange={setDraft}
      />
      {props.error != null ? (
        <p data-testid="behaviour-code-error" role="alert" className="text-[11px] text-destructive">
          {behaviourErrorText(props.error, locale)}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="xs"
          data-testid="behaviour-code-save"
          disabled={Boolean(props.readOnly) || props.source === undefined}
          onClick={() => props.onSave?.({ source: draft })}
        >
          {t.behaviourSave}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          data-testid="behaviour-code-revert"
          onClick={() => {
            setDraft(source)
            props.onRevert?.()
          }}
        >
          {t.behaviourRevert}
        </Button>
      </div>
    </section>
  )
}

/** Inline behaviour code panel of one unit. */
export function StudioBehaviourCodePanel(props: IStudioBehaviourCodePanelProps) {
  return (
    <BehaviourCodeBody
      key={`${props.unitKind ?? ''}:${props.unitId ?? ''}:${props.source ?? ''}`}
      {...props}
    />
  )
}
