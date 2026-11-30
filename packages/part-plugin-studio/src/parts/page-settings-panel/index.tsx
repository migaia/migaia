/**
 * Page Settings Panel (`studio:page-settings-panel`, §1.7): edits route/params, auth guard, page
 * title & head description, layout, page-scoped stores, and on-mount effect.
 */
import { useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IPageSettingsPatch } from '../../studio-helpers/expressive-ops.ts'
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
    locale: 'string'
  },
  events: ['save'],
  eventPayloads: { save: 'studio-action' }
})

/** Structured page-level settings form (route, guard, head, layout, onMount). */
export function StudioPageSettingsPanel(props: IStudioPageSettingsPanelProps) {
  const isZh = props.locale === 'zh'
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
      <span className="font-semibold text-foreground">{isZh ? '页面设置' : 'Page Settings'}</span>
      <Input
        aria-label="Page route"
        value={route}
        onChange={(e) => setRoute(e.target.value)}
        placeholder="/orders/:id"
        className="h-7 font-mono text-xs"
      />
      <Input
        aria-label="Page title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={isZh ? '页面标题' : 'Page title'}
        className="h-7 text-xs"
      />
      <Input
        aria-label="Head description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={isZh ? 'Meta 描述' : 'Head meta description'}
        className="h-7 text-xs"
      />
      <div className="grid grid-cols-2 gap-1.5">
        <Input
          aria-label="Route guard"
          value={guard}
          onChange={(e) => setGuard(e.target.value)}
          placeholder="auth / role"
          className="h-7 font-mono text-xs"
        />
        <Input
          aria-label="Page layout"
          value={layout}
          onChange={(e) => setLayout(e.target.value)}
          placeholder="layout id"
          className="h-7 font-mono text-xs"
        />
      </div>
      <Input
        aria-label="On-mount effect"
        value={onMount}
        onChange={(e) => setOnMount(e.target.value)}
        placeholder="onMount effect id"
        className="h-7 font-mono text-xs"
      />
      <StudioTip
        name={isZh ? '保存页面设置' : 'Save Page Settings'}
        description="Persist route, guard, head & layout"
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 w-full text-xs"
          onClick={() => props.onSave?.({ route, title, description, guard, layout, onMount })}
        >
          {isZh ? '保存页面设置' : 'Save Page Settings'}
        </Button>
      </StudioTip>
    </div>
  )
}
