/**
 * Fragments list (`studio:fragments-list`, `data-testid="editor-fragments-list"`) in the left rail:
 * the project's fragments by localized title; clicking one opens it in the fragment editor.
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** One fragment as listed: its unit id and localized title. */
export type IStudioFragmentListItem = {
  readonly id: string
  readonly label: string
}

/** Payload of the `open` event: the fragment to open. */
export type IStudioFragmentOpenDetail = {
  readonly fragmentId: string
}

/** Props accepted by `StudioFragmentsList`. */
export type IStudioFragmentsListProps = {
  readonly fragments?: readonly IStudioFragmentListItem[]
  readonly activeId?: string
  readonly locale?: string
  readonly onOpen?: (detail: IStudioFragmentOpenDetail) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioFragmentsList',
  examples: [{ fragments: [{ id: 'order-actions', label: 'Order actions' }] }],
  editor: {
    title: { zh: '片段列表', en: 'Fragments list' },
    description: {
      zh: '项目中的片段，点击打开片段编辑器',
      en: "The project's fragments; a click opens the fragment editor"
    }
  },
  props: {
    fragments: 'array',
    activeId: 'string',
    locale: 'string'
  },
  events: ['open'],
  eventPayloads: { open: 'studio-action' }
})

/** The project's fragments, each opening the fragment editor. */
export function StudioFragmentsList(props: IStudioFragmentsListProps) {
  /** Localized studio messages. */
  const t = studioMessages[normalizeUiLocale(props.locale)]
  /** Listed fragments, possibly empty. */
  const fragments = props.fragments ?? []
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex min-w-0 flex-col gap-1.5 border-t border-border/60 pt-2"
    >
      <span className="text-[11px] font-medium text-muted-foreground">{t.fragmentsTitle}</span>
      <ul data-testid="editor-fragments-list" className="flex min-w-0 flex-col gap-0.5">
        {fragments.length === 0 ? (
          <li className="px-1 text-[11px] text-muted-foreground">{t.fragmentsEmpty}</li>
        ) : (
          fragments.map((fragment) => (
            <li key={fragment.id}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-current={fragment.id === props.activeId ? 'true' : undefined}
                className="h-7 w-full justify-start truncate px-2 text-left text-xs aria-[current=true]:bg-muted"
                onClick={() => props.onOpen?.({ fragmentId: fragment.id })}
              >
                {fragment.label}
              </Button>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}
