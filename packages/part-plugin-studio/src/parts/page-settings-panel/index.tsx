/**
 * Page settings panel (`studio:page-settings-panel`): everything that belongs to a page in one
 * place, which is the route and its parameters, the guards, the title and description as messages,
 * the layout, the page-level stores and the on-mount effect. Every control writes on its own commit
 * (blur, Enter or a pick); there is no save button. The `change` event carries one
 * `IPageSettingsChange`.
 */
import type { KeyboardEvent, ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { I18nInputPair } from '../../studio-helpers/i18n-input-pair.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'
import {
  PAGE_SETTINGS_NONE,
  pageFieldChange,
  pageMetadataJson,
  routeCommit,
  routeParams,
  type IPageSettingsChange
} from '../../studio-helpers/page-settings.ts'
import { StudioCodeBlock } from '../code-block/index.tsx'

/** One choice of a settings select: a unit id and its localized title. */
export type IPageSettingsOption = {
  readonly value: string
  readonly label: string
}

/** Message values of one page text, per locale. */
export type IPageTextValues = {
  readonly zh?: string
  readonly en?: string
}

/** Props accepted by `StudioPageSettingsPanel`. */
export type IStudioPageSettingsPanelProps = {
  /** Page being edited, as stored (text fields are `$t` references). */
  readonly page?: Readonly<Record<string, unknown>>
  /** Catalog values of the page title. */
  readonly titleValues?: IPageTextValues
  /** Catalog values of the page description meta. */
  readonly descriptionValues?: IPageTextValues
  /** The project's effects, offered for the guards and on-mount. */
  readonly effectOptions?: readonly IPageSettingsOption[]
  /** The project's layouts. */
  readonly layoutOptions?: readonly IPageSettingsOption[]
  /** The project's stores. */
  readonly storeOptions?: readonly IPageSettingsOption[]
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onChange?: (change: IPageSettingsChange) => void
} & IRootProps

/** Props of one settings select. */
type ISettingsSelectProps = {
  readonly testId: string
  readonly label: string
  readonly value: string | undefined
  readonly options: readonly IPageSettingsOption[]
  readonly noneLabel: string
  readonly readOnly: boolean
  readonly onPick: (value: string) => void
}

/** Props of the page-level store list. */
type IStoreListProps = {
  readonly stores: readonly string[]
  readonly options: readonly IPageSettingsOption[]
  readonly locale: 'en' | 'zh'
  readonly readOnly: boolean
  readonly onChange: ((change: IPageSettingsChange) => void) | undefined
}

export default definePart({
  library: 'studio',
  component: 'StudioPageSettingsPanel',
  examples: [{ page: { id: 'orders', route: '/orders/:id' } }],
  props: {
    page: 'object',
    titleValues: 'object',
    descriptionValues: 'object',
    effectOptions: 'array',
    layoutOptions: 'array',
    storeOptions: 'array',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Label of `value` among `options`; the id itself when no option has it. */
function optionLabel(options: readonly IPageSettingsOption[], value: string): string {
  for (const option of options) if (option.value === value) return option.label
  return value
}

/** String value of a page field, or `undefined` when it is not a non-empty string. */
function stringField(page: Readonly<Record<string, unknown>>, field: string): string | undefined {
  /** Raw field value. */
  const value = page[field]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Store ids of the root node's `stores` layer. */
function pageStores(page: Readonly<Record<string, unknown>>): readonly string[] {
  /** Root node of the page. */
  const root = page.root as { readonly stores?: unknown } | undefined
  return Array.isArray(root?.stores)
    ? root.stores.filter((id): id is string => typeof id === 'string')
    : []
}

/** Sends the route write for a committed input, unless it is blank or unchanged. */
function commitRoute(
  raw: string,
  route: string,
  onChange: ((change: IPageSettingsChange) => void) | undefined
): void {
  /** Write request, if any. */
  const change = routeCommit(raw, route)
  if (change !== undefined) onChange?.(change)
}

/** Commits the route input on Enter by blurring it, so blur is the one commit path. */
function blurOnEnter(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') event.currentTarget.blur()
}

/** Select over unit options plus a "none" choice; the trigger shows the chosen title. */
function SettingsSelect(props: ISettingsSelectProps): ReactElement {
  /** Selected value, the none token when the field is not set. */
  const value = props.value ?? PAGE_SETTINGS_NONE
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground">{props.label}</span>
      <Select value={value} disabled={props.readOnly} onValueChange={props.onPick}>
        <SelectTrigger size="sm" data-testid={props.testId} className="h-7 w-full text-xs">
          <SelectValue>
            {value === PAGE_SETTINGS_NONE ? props.noneLabel : optionLabel(props.options, value)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={PAGE_SETTINGS_NONE} className="text-xs">
            {props.noneLabel}
          </SelectItem>
          {props.options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="text-xs">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}

/** Page-level stores with a remove button each, and a select adding one more. */
function StoreList(props: IStoreListProps): ReactElement {
  /** Localized studio messages. */
  const t = studioMessages[props.locale]
  /** Listed store ids, for the "not yet added" filter. */
  const listed = new Set(props.stores)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground">{t.pageStoresLabel}</span>
      <ul data-testid="page-stores" className="flex flex-wrap gap-1">
        {props.stores.map((id) => (
          <li
            key={id}
            data-store={id}
            className="flex items-center gap-1 rounded border border-border px-1.5"
          >
            <span>{optionLabel(props.options, id)}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${t.pageStoreRemove} ${optionLabel(props.options, id)}`}
              disabled={props.readOnly}
              className="h-5 px-1 text-xs"
              onClick={() =>
                props.onChange?.({
                  op: 'stores',
                  value: props.stores.length > 1 ? props.stores.filter((s) => s !== id) : null
                })
              }
            >
              ×
            </Button>
          </li>
        ))}
      </ul>
      <Select
        value=""
        disabled={props.readOnly}
        onValueChange={(id) =>
          id !== '' && props.onChange?.({ op: 'stores', value: [...props.stores, id] })
        }
      >
        <SelectTrigger size="sm" data-testid="page-store-add" className="h-7 w-full text-xs">
          <SelectValue placeholder={t.pageStoreAdd} />
        </SelectTrigger>
        <SelectContent>
          {props.options
            .filter((option) => !listed.has(option.value))
            .map((option) => (
              <SelectItem key={option.value} value={option.value} className="text-xs">
                {option.label}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Page settings form; each control writes one page field, text or layer. */
export function StudioPageSettingsPanel(props: IStudioPageSettingsPanelProps) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** True when nothing can be edited: a read-only project, or no page open (a layout tree). */
  const readOnly = Boolean(props.readOnly) || props.page === undefined
  /** Page being edited (empty while none is open). */
  const page = props.page ?? {}
  /** Committed route. */
  const route = stringField(page, 'route') ?? ''
  /** Effect choices shared by the guards and on-mount. */
  const effects = props.effectOptions ?? []
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="page-settings"
      className="flex w-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <span className="font-semibold text-foreground">{t.pageSettings}</span>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-muted-foreground">{t.pageRouteLabel}</span>
        <Input
          key={route}
          data-testid="page-route"
          aria-label={t.ariaPageRoute}
          disabled={readOnly}
          defaultValue={route}
          placeholder={t.pageRoutePlaceholder}
          className="h-7 font-mono text-xs"
          onKeyDown={blurOnEnter}
          onBlur={(e) => commitRoute(e.currentTarget.value, route, props.onChange)}
        />
      </label>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-muted-foreground">{t.pageRouteParams}</span>
        <ul data-testid="page-route-params" className="flex flex-wrap gap-1">
          {routeParams(route).map((name) => (
            <li
              key={name}
              data-param={name}
              className="rounded border border-border px-1.5 font-mono"
            >
              {name}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-muted-foreground">{t.pageTitleLabel}</span>
        <I18nInputPair
          nodeId={stringField(page, 'id')}
          zh={props.titleValues?.zh}
          en={props.titleValues?.en}
          zhTestId="page-title-zh"
          enTestId="page-title-en"
          locale={locale}
          readOnly={readOnly}
          onCommit={(values) => props.onChange?.({ op: 'text', name: 'title', ...values })}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-muted-foreground">{t.pageDescriptionLabel}</span>
        <I18nInputPair
          nodeId={stringField(page, 'id')}
          zh={props.descriptionValues?.zh}
          en={props.descriptionValues?.en}
          zhTestId="page-description-zh"
          enTestId="page-description-en"
          locale={locale}
          readOnly={readOnly}
          onCommit={(values) => props.onChange?.({ op: 'text', name: 'description', ...values })}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SettingsSelect
          testId="page-guard"
          label={t.pageGuardLabel}
          value={stringField(page, 'guard')}
          options={effects}
          noneLabel={t.settingsNone}
          readOnly={readOnly}
          onPick={(value) => props.onChange?.(pageFieldChange('guard', value))}
        />
        <SettingsSelect
          testId="page-leave-guard"
          label={t.pageLeaveGuardLabel}
          value={stringField(page, 'leaveGuard')}
          options={effects}
          noneLabel={t.settingsNone}
          readOnly={readOnly}
          onPick={(value) => props.onChange?.(pageFieldChange('leaveGuard', value))}
        />
        <SettingsSelect
          testId="page-onmount"
          label={t.pageOnMountLabel}
          value={stringField(page, 'onMount')}
          options={effects}
          noneLabel={t.settingsNone}
          readOnly={readOnly}
          onPick={(value) => props.onChange?.(pageFieldChange('onMount', value))}
        />
        <SettingsSelect
          testId="page-layout"
          label={t.pageLayoutLabel}
          value={stringField(page, 'layout')}
          options={props.layoutOptions ?? []}
          noneLabel={t.settingsNone}
          readOnly={readOnly}
          onPick={(value) => props.onChange?.(pageFieldChange('layout', value))}
        />
      </div>
      <StoreList
        stores={pageStores(page)}
        options={props.storeOptions ?? []}
        locale={locale}
        readOnly={readOnly}
        onChange={props.onChange}
      />
      <StudioCodeBlock
        title={t.pageMetadataTitle}
        code={pageMetadataJson(props.page)}
        testId="code-page-metadata"
      />
    </div>
  )
}
