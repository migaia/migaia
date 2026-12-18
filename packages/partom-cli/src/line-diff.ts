/**
 * Line diff of two texts in linear time, printed as hunks (`@@ -a +b @@`, then ` `, `-` and `+`
 * lines). The diff is always correct, though not always the shortest: after a difference it resumes
 * at the next line that occurs once in both texts.
 */

/** Unchanged lines shown around a change. */
const CONTEXT_LINES = 2

/** One replaced span: lines `[a0, a1)` of the old text become `[b0, b1)` of the new one. */
type ISpan = { readonly a0: number; readonly a1: number; readonly b0: number; readonly b1: number }

/** Position of each line that occurs exactly once in `lines`. */
function uniqueLines(lines: readonly string[]): ReadonlyMap<string, number> {
  /** Position per line; -1 once a line repeats. */
  const at = new Map<string, number>()
  for (let i = 0; i < lines.length; i += 1) at.set(lines[i], at.has(lines[i]) ? -1 : i)
  return at
}

/** Spans in which `a` and `b` differ, in order. */
function changedSpans(a: readonly string[], b: readonly string[]): readonly ISpan[] {
  /** End of the differing part in each text, after dropping the common tail. */
  let [endA, endB] = [a.length, b.length]
  while (endA > 0 && endB > 0 && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
  }
  const inA = uniqueLines(a)
  const inB = uniqueLines(b)
  const spans: ISpan[] = []
  let [i, j] = [0, 0]
  while (i < endA || j < endB) {
    if (i < endA && j < endB && a[i] === b[j]) {
      i += 1
      j += 1
      continue
    }
    const [a0, b0] = [i, j]
    /** Next old line found once in both texts, at or after the new cursor. */
    let resume = -1
    while (i < endA) {
      const there = inB.get(a[i]) ?? -1
      if (there >= j && there < endB && inA.get(a[i]) === i) {
        resume = there
        break
      }
      i += 1
    }
    j = resume < 0 ? endB : resume
    spans.push({ a0, a1: i, b0, b1: j })
  }
  return spans
}

/** Hunks that turn `before` into `after`, at most `maxLines` lines; empty when the texts match. */
export function lineDiff(before: string, after: string, maxLines = 200): string {
  const a = before.length === 0 ? [] : before.split('\n')
  const b = after.length === 0 ? [] : after.split('\n')
  const out: string[] = []
  for (const span of changedSpans(a, b)) {
    const from = Math.max(0, span.a0 - CONTEXT_LINES)
    out.push(`@@ -${from + 1} +${span.b0 - (span.a0 - from) + 1} @@`)
    for (let i = from; i < span.a0; i += 1) out.push(` ${a[i]}`)
    for (let i = span.a0; i < span.a1; i += 1) out.push(`-${a[i]}`)
    for (let i = span.b0; i < span.b1; i += 1) out.push(`+${b[i]}`)
    for (let i = span.a1; i < Math.min(a.length, span.a1 + CONTEXT_LINES); i += 1)
      out.push(` ${a[i]}`)
  }
  if (out.length <= maxLines) return out.join('\n')
  return [...out.slice(0, maxLines), `… ${out.length - maxLines} more lines`].join('\n')
}
