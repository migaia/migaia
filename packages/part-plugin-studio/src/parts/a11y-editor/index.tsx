/**
 * Accessibility section editor (`studio:a11y-editor`) rendered inside
 * `inspector-section-accessibility`: edits `aria.label` as a bilingual zh/en `$t` message pair
 * (`aria-label-zh`, `aria-label-en`) and shows derived read-only ARIA semantics.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { I18nInputPair } from '../../studio-helpers/i18n-input-pair.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Payload emitted when the user commits `aria-label` bilingual message edits. */
export type IA11yI18nCommit = {
  readonly kind: 'aria'
  readonly name: 'label'
  readonly key: string
  readonly zh: string
  readonly en: string
}

/** Props accepted by `StudioA11yEditor`. */
export type IStudioA11yEditorProps = {
  readonly nodeId?: string
  readonly ariaLabelZh?: string
  readonly ariaLabelEn?: string
  readonly ariaLabelKey?: string
  readonly derivedRole?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onCommitI18n?: (detail: IA11yI18nCommit) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioA11yEditor',
  examples: [{ nodeId: 'reload', derivedRole: 'button' }],
  props: {
    nodeId: 'string',
    ariaLabelZh: 'string',
    ariaLabelEn: 'string',
    ariaLabelKey: 'string',
    derivedRole: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['commitI18n'],
  eventPayloads: { commitI18n: 'studio-action' }
})

/** Accessible name bilingual editor and read-only derived ARIA summary. */
export function StudioA11yEditor(props: IStudioA11yEditorProps) {
  if (!props.nodeId) return null
  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[11px] font-medium text-foreground">{t.ariaLabelTitle}</span>
        <I18nInputPair
          nodeId={props.nodeId}
          zh={props.ariaLabelZh ?? ''}
          en={props.ariaLabelEn ?? ''}
          refKey={props.ariaLabelKey}
          zhTestId="aria-label-zh"
          enTestId="aria-label-en"
          locale={locale}
          readOnly={props.readOnly}
          onCommit={({ zh, en }) =>
            props.onCommitI18n?.({
              kind: 'aria',
              name: 'label',
              key: props.ariaLabelKey ?? '',
              zh,
              en
            })
          }
        />
      </div>
      <div
        data-testid="derived-aria-info"
        className="flex items-center justify-between gap-2 rounded border border-border/70 bg-muted/35 px-2 py-1 text-[11px]"
      >
        <span className="text-muted-foreground">{t.derivedAriaRole}</span>
        <Badge variant="outline" className="h-5 px-1.5 font-mono text-[10px]">
          {props.derivedRole || t.derivedAriaNone}
        </Badge>
      </div>
    </div>
  )
}
