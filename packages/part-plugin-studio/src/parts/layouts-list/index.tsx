/**
 * Custom layouts list (`studio:layouts-list`) in the left rail: the "add custom layout" button that
 * opens the layout designer for a new layout, and the project's saved metadata-tree layouts by
 * localized name; clicking one reopens it in the designer.
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'

/** One saved layout as listed: its unit id and localized name. */
export type IStudioLayoutListItem = {
  readonly id: string
  readonly label: string
}

/** Payload of the `open` event: the saved layout to reopen, or none for a new layout. */
export type IStudioLayoutOpenDetail = {
  readonly layoutId?: string
}

/** Props accepted by `StudioLayoutsList`. */
export type IStudioLayoutsListProps = {
  readonly layouts?: readonly IStudioLayoutListItem[]
  readonly activeId?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onOpen?: (detail: IStudioLayoutOpenDetail) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioLayoutsList',
  examples: [{ layouts: [{ id: 'ops-board', label: 'Ops board' }] }],
  editor: {
    title: { zh: '布局列表', en: 'Layouts list' },
    description: {
      zh: '添加自定义布局的入口和已保存的布局',
      en: 'Entry point to add a custom layout, and the saved layouts'
    }
  },
  props: {
    layouts: 'array',
    activeId: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['open'],
  eventPayloads: { open: 'studio-action' }
})

/** Add button plus the saved layouts, each reopening the designer. */
export function StudioLayoutsList(props: IStudioLayoutsListProps) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Saved layouts, possibly empty. */
  const layouts = props.layouts ?? []
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex min-w-0 flex-col gap-1.5 border-t border-border/60 pt-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">{t.layoutsTitle}</span>
        <StudioTip
          name={t.addLayout}
          description={t.addLayoutDesc}
          disabledReason={props.readOnly ? t.addLayoutReadOnlyReason : undefined}
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(props.readOnly)}
            data-testid="editor-add-layout-btn"
            className="h-7 rounded-[6px] px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-45"
            onClick={() => !props.readOnly && props.onOpen?.({})}
          >
            {t.addLayout}
          </Button>
        </StudioTip>
      </div>
      <ul data-testid="editor-layouts-list" className="flex min-w-0 flex-col gap-0.5">
        {layouts.length === 0 ? (
          <li className="px-1 text-[11px] text-muted-foreground">{t.layoutsEmpty}</li>
        ) : (
          layouts.map((layout) => (
            <LayoutListEntry
              key={layout.id}
              layout={layout}
              active={layout.id === props.activeId}
              readOnly={Boolean(props.readOnly)}
              onOpen={props.onOpen}
            />
          ))
        )}
      </ul>
    </div>
  )
}

/** Props of one listed layout. */
type ILayoutListEntryProps = {
  readonly layout: IStudioLayoutListItem
  readonly active: boolean
  readonly readOnly: boolean
  readonly onOpen: IStudioLayoutsListProps['onOpen']
}

/** One saved layout; a click opens it in the designer unless the project is read-only. */
function LayoutListEntry(props: ILayoutListEntryProps) {
  return (
    <li>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={props.readOnly}
        aria-current={props.active ? 'true' : undefined}
        className="h-7 w-full justify-start truncate px-2 text-left text-xs aria-[current=true]:bg-muted"
        onClick={() => !props.readOnly && props.onOpen?.({ layoutId: props.layout.id })}
      >
        {props.layout.label}
      </Button>
    </li>
  )
}
