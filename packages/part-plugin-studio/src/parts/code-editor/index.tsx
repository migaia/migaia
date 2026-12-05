/**
 * Behaviour code editor (`studio:code-editor`): a monospace textarea with one gutter number per
 * source line. Tab indents by two spaces and puts the caret after the indent, which reads and sets
 * the DOM selection, so this leaf declares an escape. The page owns the text: `change` sends each
 * edit and `value` shows it.
 */
import type { KeyboardEvent, ReactElement } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { insertIndent } from '../../studio-helpers/behaviour-code.ts'

/** Props accepted by `StudioCodeEditor`. */
export type IStudioCodeEditorProps = {
  /** Text shown in the editor. */
  readonly value?: string
  /** Accessible name of the editor. */
  readonly label?: string
  readonly readOnly?: boolean
  readonly testId?: string
  /** Called with the whole edited text. */
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: {
    reason: 'reads and sets the textarea selection to indent on Tab, which metadata cannot',
    kind: 'dom-measure'
  },
  library: 'studio',
  component: 'StudioCodeEditor',
  examples: [
    {
      value: 'export async function load() {\n  return 1\n}\n',
      label: 'load',
      readOnly: false,
      testId: 'code-editor'
    }
  ],
  props: { value: 'string', label: 'string', readOnly: 'boolean', testId: 'string' },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } }
})

/** Replaces the selection with two spaces on Tab, keeping focus in the editor. */
function indentOnTab(event: KeyboardEvent<HTMLTextAreaElement>, onChange?: (v: string) => void) {
  if (event.key !== 'Tab' || event.shiftKey) return
  event.preventDefault()
  /** Editor element. */
  const area = event.currentTarget
  /** Text and caret after the indent. */
  const next = insertIndent(area.value, area.selectionStart, area.selectionEnd)
  onChange?.(next.value)
  // The controlled value re-renders after this handler; place the caret on the next frame.
  requestAnimationFrame(() => area.setSelectionRange(next.caret, next.caret))
}

/** Number of lines in `text`: one more than its line breaks, counted in one pass. */
function lineCount(text: string): number {
  /** Lines seen so far. */
  let count = 1
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) count += 1
  return count
}

/** Gutter text: the numbers 1 to `count`, one per line, joined once. */
function gutterText(count: number): string {
  /** Line numbers, 1-based. */
  const numbers: number[] = []
  for (let n = 1; n <= count; n += 1) numbers.push(n)
  return numbers.join('\n')
}

/** Monospace source editor with a line-number gutter. */
export function StudioCodeEditor(props: IStudioCodeEditorProps): ReactElement {
  /** Text shown. */
  const value = props.value ?? ''
  /** Number of source lines. */
  const count = lineCount(value)
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex max-h-[420px] min-h-[220px] overflow-auto rounded border border-border bg-[var(--surface-1)] font-mono text-[11px] leading-[18px]"
    >
      <div
        aria-hidden="true"
        data-gutter=""
        className="select-none whitespace-pre border-r border-border px-2 py-1.5 text-right text-muted-foreground"
      >
        {gutterText(count)}
      </div>
      <textarea
        data-testid={props.testId}
        aria-label={props.label}
        spellCheck={false}
        readOnly={Boolean(props.readOnly)}
        value={value}
        rows={count}
        wrap="off"
        className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 outline-none"
        onChange={(e) => props.onChange?.(e.currentTarget.value)}
        onKeyDown={(e) => indentOnTab(e, props.onChange)}
      />
    </div>
  )
}
