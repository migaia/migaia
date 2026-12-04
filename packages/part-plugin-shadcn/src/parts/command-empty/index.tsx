/**
 * Shadcn command empty-state part (`shadcn:command-empty`): text shown in a `shadcn:command-list`
 * when no `shadcn:command-item` matches the query. Items that do not match render nothing, so the
 * empty state shows exactly when it is the list's only child.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCommandEmpty`. */
type IShadcnCommandEmptyProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommandEmpty',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:command' }] },
    category: 'menu',
    title: { zh: '无结果提示', en: 'No results' },
    label: 'No results',
    description: {
      zh: '没有命令匹配搜索词时显示的提示',
      en: 'Text shown when no command matches the query.'
    },
    examples: [
      {
        text: { zh: '未找到匹配项。', en: 'No results found.' },
        className: 'py-6',
        testId: 'shadcn-command-empty'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Centered note, hidden while any sibling item is shown. */
export function ShadcnCommandEmpty(props: IShadcnCommandEmptyProps) {
  return (
    <div
      data-slot="command-empty"
      className={`hidden py-4 text-center text-xs text-muted-foreground only:block ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </div>
  )
}
