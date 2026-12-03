/**
 * Helpers of the inline behaviour code panel: Tab indentation in the source textarea and the
 * localized text of a refused save.
 */
import { HostErrorCode } from '@migaia/part-host'
import { studioMessages } from './messages.ts'

/** A refused save as the dev server reports it: the host error code and its message. */
export type IBehaviourError = {
  readonly code?: string
  readonly message: string
}

/** Indent inserted by Tab in the source editor. */
const INDENT = '  '

/** Line and column a parser message names, as `set-unit-source` writes them. */
const LINE_COLUMN = /\(line (\d+), column (\d+)\)/

/**
 * `value` with the selection `start`..`end` replaced by two spaces, and the caret placed after
 * them. Used by Tab in the source editor, so Tab indents instead of leaving the field.
 */
export function insertIndent(
  value: string,
  start: number,
  end: number
): { readonly value: string; readonly caret: number } {
  return { value: value.slice(0, start) + INDENT + value.slice(end), caret: start + INDENT.length }
}

/**
 * Text of a refused save in `locale`: a syntax error names its line and column; any other refusal
 * keeps the server's detail after a localized lead.
 */
export function behaviourErrorText(error: IBehaviourError, locale: 'en' | 'zh'): string {
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Line and column of a syntax error, if the message names them. */
  const at = LINE_COLUMN.exec(error.message)
  if (error.code === HostErrorCode.PARSE_FAILED && at !== null)
    return t.behaviourSyntaxError.replace('{line}', at[1]).replace('{column}', at[2])
  return t.behaviourRefused.replace('{detail}', error.message)
}
