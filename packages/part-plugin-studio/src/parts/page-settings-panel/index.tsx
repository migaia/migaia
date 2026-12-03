/**
 * Page Settings Panel (`studio:page-settings-panel`, §1.7): edits route/params, auth guard, page
 * title & head description, layout, page-scoped stores, and on-mount effect.
 */
import { useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import type { IPageSettingsPatch } from '../../studio-helpers/expressive-ops.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'

/** Props accepted by `StudioPageSettingsPanel`. */
export type IStudioPageSettingsPanelProps = {
  readonly route?: string
  readonly title?: string
  readonly description?: string
  readonly guard?: string
  readonly layout?: string
  readonly onMount?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onSave?: (patch: IPageSettingsPatch) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioPageSettingsPanel',
  examples: [{ route: '/orders/:id', title: 'Order Detail' }],
  props: {
    route: 'string',
    title: 'string',
    description: 'string',
    guard: 'string',
    layout: 'string',
    onMount: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['save'],
  eventPayloads: { save: 'studio-action' }
})

/** Structured page-level settings form (route, guard, head, layout, onMount). */
export function StudioPageSettingsPanel(props: IStudioPageSettingsPanelProps) {
  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]
  const readOnly = Boolean(props.readOnly)
  const [route, setRoute] = useState(props.route ?? '/')
  const [title, setTitle] = useState(props.title ?? '')
  const [description, setDescription] = useState(props.description ?? '')
  const [guard, setGuard] = useState(props.guard ?? '')
  const [layout, setLayout] = useState(props.layout ?? '')
  const [onMount, setOnMount] = useState(props.onMount ?? '')

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="studio-page-settings"
      className="flex w-full min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <span className="font-semibold text-foreground">{t.pageSettings}</span>
      <Input
        aria-label={t.ariaPageRoute}
        disabled={readOnly}
        readOnly={readOnly}
        value={route}
        onChange={(e) => setRoute(e.target.value)}
        placeholder={t.pageRoutePlaceholder}
        className="h-7 font-mono text-xs"
      />
      <Input
        aria-label={t.ariaPageTitle}
        disabled={readOnly}
        readOnly={readOnly}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t.pageTitlePlaceholder}
        className="h-7 text-xs"
      />
      <Input
        aria-label={t.ariaHeadDesc}
        disabled={readOnly}
        readOnly={readOnly}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t.pageDescPlaceholder}
        className="h-7 text-xs"
      />
      <div className="grid grid-cols-2 gap-1.5">
        <Input
          aria-label={t.ariaRouteGuard}
          disabled={readOnly}
          readOnly={readOnly}
          value={guard}
          onChange={(e) => setGuard(e.target.value)}
          placeholder={t.pageGuardPlaceholder}
          className="h-7 font-mono text-xs"
        />
        <Input
          aria-label={t.ariaPageLayout}
          disabled={readOnly}
          readOnly={readOnly}
          value={layout}
          onChange={(e) => setLayout(e.target.value)}
          placeholder={t.pageLayoutPlaceholder}
          className="h-7 font-mono text-xs"
        />
      </div>
      <Input
        aria-label={t.ariaOnMountEffect}
        disabled={readOnly}
        readOnly={readOnly}
        value={onMount}
        onChange={(e) => setOnMount(e.target.value)}
        placeholder={t.pageOnMountPlaceholder}
        className="h-7 font-mono text-xs"
      />
      <StudioTip
        name={t.savePageSettings}
        description={readOnly ? t.readOnlyHint : t.savePageSettings}
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={readOnly}
          className="h-7 w-full text-xs"
          onClick={() =>
            !readOnly && props.onSave?.({ route, title, description, guard, layout, onMount })
          }
        >
          {t.savePageSettings}
        </Button>
      </StudioTip>
    </div>
  )
}
