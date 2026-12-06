/**
 * Line diff of two texts for release previews. It finds the unchanged lines at the start and at the
 * end, and reports the middle as removed and added lines with a little unchanged context. That is
 * linear in the line count and exact for one changed region, which is how one release usually
 * differs from the one before it; several separate edits show as one wider region.
 */

/** Kind of one diff line. */
export const TextDiffOp = {
  /** Unchanged context line. */
  same: 'same',
  /** Line only in the earlier text. */
  removed: 'removed',
  /** Line only in the later text. */
  added: 'added'
} as const

export type TextDiffOp = keyof typeof TextDiffOp

/** One line of a diff. */
export type ITextDiffLine = { readonly op: TextDiffOp; readonly text: string }

/** Unchanged lines kept before and after the changed region. */
const CONTEXT_LINES = 2

/** Lines of `text`; the empty text has none. */
function splitLines(text: string): readonly string[] {
  return text === '' ? [] : text.split('\n')
}

/**
 * Diff of `before` and `after`: up to two unchanged lines, the removed lines, the added lines, then
 * up to two unchanged lines. Equal texts answer no lines.
 */
export function diffTextLines(before: string, after: string): readonly ITextDiffLine[] {
  /** Earlier lines. */
  const a = splitLines(before)
  /** Later lines. */
  const b = splitLines(after)
  /** Count of equal leading lines. */
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1
  if (head === a.length && head === b.length) return []
  /** Count of equal trailing lines, not overlapping the leading ones. */
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail += 1
  }
  /** Diff lines in order. */
  const lines: ITextDiffLine[] = []
  for (let i = Math.max(0, head - CONTEXT_LINES); i < head; i += 1) {
    lines.push({ op: TextDiffOp.same, text: a[i]! })
  }
  for (let i = head; i < a.length - tail; i += 1) {
    lines.push({ op: TextDiffOp.removed, text: a[i]! })
  }
  for (let i = head; i < b.length - tail; i += 1) {
    lines.push({ op: TextDiffOp.added, text: b[i]! })
  }
  /** End of the trailing context. */
  const contextEnd = Math.min(a.length, a.length - tail + CONTEXT_LINES)
  for (let i = a.length - tail; i < contextEnd; i += 1) {
    lines.push({ op: TextDiffOp.same, text: a[i]! })
  }
  return lines
}
