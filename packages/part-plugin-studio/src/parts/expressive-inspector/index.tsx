/**
 * Expressive Inspector Panel (`studio:expressive-inspector`): visual Flex/Grid & per-breakpoint
 * `responsive` layout controls, state style presets with advanced raw-class toggle, named slot
 * assignment & fragment extraction, inline zh/en `$t` creator, Model Form / Table Column
 * generators, and VS Code link.
 */
import { useState } from 'react'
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
import { buildVscodeFileUrl } from '../../studio-helpers/expressive-ops.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'

/** Breakpoints supported in the Responsive Layout editor. */
const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const
/** Supported visual interaction & data states. */
const NODE_STATES = ['hover', 'focus', 'disabled', 'loading', 'empty'] as const
/** Named slot presets for container/overlay insertion. */
const SLOT_NAMES = ['default', 'header', 'footer', 'trigger', 'content'] as const
/** Visual state style presets mapping preset id to Tailwind utility class. */
const STATE_PRESETS = [
  { id: 'dim', className: 'opacity-50' },
  { id: 'ring', className: 'ring-2 ring-primary' },
  { id: 'muted', className: 'bg-muted/60' },
  { id: 'disabled', className: 'cursor-not-allowed opacity-60' }
] as const

/** Props accepted by `StudioExpressiveInspector`. */
export type IStudioExpressiveInspectorProps = {
  readonly nodeId?: string
  readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly folderPath?: string
  readonly unitPath?: string
  readonly unitSource?: string
  readonly modelIds?: readonly string[]
  readonly onResponsiveChange?: (detail: {
    readonly breakpoint: string
    readonly layout: Readonly<Record<string, unknown>>
  }) => void
  readonly onStateChange?: (detail: { readonly state: string; readonly className: string }) => void
  readonly onPreviewStateChange?: (state: string) => void
  readonly onOverlayPreviewChange?: (open: boolean) => void
  readonly onCreateMessage?: (detail: {
    readonly key: string
    readonly en: string
    readonly zh: string
  }) => void
  readonly onGenerateForm?: (detail: { readonly modelId: string }) => void
  readonly onMapColumns?: (detail: { readonly modelId: string }) => void
  readonly onSaveFragment?: (detail: { readonly nodeId: string; readonly slot: string }) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioExpressiveInspector',
  examples: [{ nodeId: 'hero-1', deviceWidth: 'desktop' }],
  props: {
    nodeId: 'string',
    deviceWidth: 'string',
    locale: 'string',
    readOnly: 'boolean',
    folderPath: 'string',
    unitPath: 'string',
    unitSource: 'string',
    modelIds: 'array'
  },
  events: [
    'responsiveChange',
    'stateChange',
    'previewStateChange',
    'overlayPreviewChange',
    'createMessage',
    'generateForm',
    'mapColumns',
    'saveFragment'
  ],
  eventPayloads: {
    responsiveChange: 'studio-action',
    stateChange: 'studio-action',
    previewStateChange: 'studio-action',
    overlayPreviewChange: 'studio-action',
    createMessage: 'studio-action',
    generateForm: 'studio-action',
    mapColumns: 'studio-action',
    saveFragment: 'studio-action'
  }
})

/** Visual expressiveness editor for responsive layout, states, slots, i18n, and model generators. */
export function StudioExpressiveInspector(props: IStudioExpressiveInspectorProps) {
  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]
  const readOnly = Boolean(props.readOnly)
  const bpLabels: Readonly<Record<(typeof BREAKPOINTS)[number], string>> = {
    desktop: t.bpDesktop,
    tablet: t.bpTablet,
    mobile: t.bpMobile
  }
  const stateLabels: Readonly<Record<(typeof NODE_STATES)[number], string>> = {
    hover: t.stateHover,
    focus: t.stateFocus,
    disabled: t.stateDisabled,
    loading: t.stateLoading,
    empty: t.stateEmpty
  }
  const slotLabels: Readonly<Record<(typeof SLOT_NAMES)[number], string>> = {
    default: t.slotDefault,
    header: t.slotHeader,
    footer: t.slotFooter,
    trigger: t.slotTrigger,
    content: t.slotContent
  }
  const presetLabels: Readonly<Record<(typeof STATE_PRESETS)[number]['id'], string>> = {
    dim: t.statePresetDim,
    ring: t.statePresetRing,
    muted: t.statePresetMuted,
    disabled: t.statePresetDisabled
  }

  const [bp, setBp] = useState<string>(props.deviceWidth ?? 'desktop')
  const [display, setDisplay] = useState('flex')
  const [direction, setDirection] = useState('column')
  const [gap, setGap] = useState('4')
  const [align, setAlign] = useState('start')
  const [columns, setColumns] = useState('1fr 1fr')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [activeState, setActiveState] = useState<string>('hover')
  const [statePreset, setStatePreset] = useState<string>('dim')
  const [stateClass, setStateClass] = useState('opacity-50')
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [msgKey, setMsgKey] = useState('')
  const [msgEn, setMsgEn] = useState('')
  const [msgZh, setMsgZh] = useState('')
  const [slot, setSlot] = useState('default')
  const [selectedModel, setSelectedModel] = useState(props.modelIds?.[0] ?? '')
  const effectiveModel = selectedModel || props.modelIds?.[0] || ''

  if (!props.nodeId) return null
  const vscodeUrl = buildVscodeFileUrl(props.folderPath, props.unitPath ?? '')

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="studio-expressive-inspector"
      className="flex w-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 text-xs"
    >
      {/* Visual Responsive Layout */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="font-semibold text-foreground">{t.responsiveLayout}</span>
          <div className="flex gap-1">
            {BREAKPOINTS.map((b) => (
              <StudioTip
                key={b}
                name={bpLabels[b]}
                description={`${t.applyToBreakpoint} ${bpLabels[b]}`}
              >
                <Button
                  type="button"
                  size="sm"
                  data-bp={b}
                  disabled={readOnly}
                  variant={bp === b ? 'secondary' : 'ghost'}
                  className="h-6 px-1.5 text-[10px]"
                  onClick={() => setBp(b)}
                >
                  {bpLabels[b]}
                </Button>
              </StudioTip>
            ))}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
          <Select disabled={readOnly} value={display} onValueChange={setDisplay}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaLayoutDisplay}
              className="h-7 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="flex">{t.layoutDisplayFlex}</SelectItem>
              <SelectItem value="grid">{t.layoutDisplayGrid}</SelectItem>
              <SelectItem value="block">{t.layoutDisplayBlock}</SelectItem>
            </SelectContent>
          </Select>
          <Select disabled={readOnly} value={direction} onValueChange={setDirection}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaFlexDirection}
              className="h-7 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="row">{t.layoutDirRow}</SelectItem>
              <SelectItem value="column">{t.layoutDirColumn}</SelectItem>
            </SelectContent>
          </Select>
          <Select disabled={readOnly} value={gap} onValueChange={setGap}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaLayoutGap}
              className="h-7 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2">{t.layoutGapCompact}</SelectItem>
              <SelectItem value="4">{t.layoutGapNormal}</SelectItem>
              <SelectItem value="8">{t.layoutGapRelaxed}</SelectItem>
            </SelectContent>
          </Select>
          <Select disabled={readOnly} value={align} onValueChange={setAlign}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaLayoutAlign}
              className="h-7 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="start">{t.layoutAlignStart}</SelectItem>
              <SelectItem value="center">{t.layoutAlignCenter}</SelectItem>
              <SelectItem value="end">{t.layoutAlignEnd}</SelectItem>
              <SelectItem value="between">{t.layoutAlignBetween}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {showAdvanced ? (
          <Input
            aria-label={t.ariaGridColumns}
            disabled={readOnly}
            readOnly={readOnly}
            value={columns}
            onChange={(e) => setColumns(e.target.value)}
            placeholder="1fr 1fr"
            className="h-7 font-mono text-xs"
          />
        ) : null}
        <div className="flex gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={readOnly}
            className="h-7 flex-1 text-xs"
            onClick={() =>
              !readOnly &&
              props.onResponsiveChange?.({
                breakpoint: bp,
                layout: { display, direction, gap: `${Number(gap) * 4}px`, align, columns }
              })
            }
          >
            {`${t.applyToBreakpoint} ${bpLabels[bp as (typeof BREAKPOINTS)[number]] ?? bp}`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={showAdvanced ? 'secondary' : 'ghost'}
            disabled={readOnly}
            className="h-7 px-2 text-[10px]"
            onClick={() => setShowAdvanced((prev) => !prev)}
          >
            {t.advancedToggle}
          </Button>
        </div>
      </div>

      {/* States & Variants + Overlay Preview */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="font-semibold text-foreground">{t.statesTitle}</span>
        <div className="flex flex-wrap gap-1">
          {NODE_STATES.map((st) => (
            <Button
              key={st}
              type="button"
              size="sm"
              disabled={readOnly}
              data-state-choice={st}
              variant={activeState === st ? 'secondary' : 'ghost'}
              className="h-6 px-1.5 text-[10px]"
              onClick={() => {
                setActiveState(st)
                props.onPreviewStateChange?.(st)
              }}
            >
              {stateLabels[st]}
            </Button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Select
            disabled={readOnly}
            value={statePreset}
            onValueChange={(presetId) => {
              setStatePreset(presetId)
              const found = STATE_PRESETS.find((p) => p.id === presetId)
              if (found) setStateClass(found.className)
            }}
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaStatePreset}
              className="h-7 min-w-0 flex-1 text-xs"
            >
              <SelectValue placeholder={t.statePresetNone} />
            </SelectTrigger>
            <SelectContent>
              {STATE_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {presetLabels[p.id]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={readOnly}
            className="h-7 px-2 text-xs"
            onClick={() =>
              !readOnly && props.onStateChange?.({ state: activeState, className: stateClass })
            }
          >
            {t.save}
          </Button>
        </div>
        {showAdvanced ? (
          <Input
            aria-label={t.ariaStateClass}
            disabled={readOnly}
            readOnly={readOnly}
            value={stateClass}
            onChange={(e) => setStateClass(e.target.value)}
            placeholder={t.stateClassPlaceholder}
            className="h-7 min-w-0 font-mono text-xs"
          />
        ) : null}
        <Button
          type="button"
          size="sm"
          disabled={readOnly}
          variant={overlayOpen ? 'secondary' : 'outline'}
          className="h-7 w-full text-xs"
          onClick={() => {
            if (readOnly) return
            const next = !overlayOpen
            setOverlayOpen(next)
            props.onOverlayPreviewChange?.(next)
          }}
        >
          {overlayOpen ? t.closeOverlay : t.openOverlay}
        </Button>
      </div>

      {/* Slots & Fragment Extraction */}
      <div
        data-testid="inspector-slots-section"
        className="flex flex-col gap-1.5 border-t border-border pt-2"
      >
        <span className="font-semibold text-foreground">{t.sectionSlots}</span>
        <div className="flex items-center gap-1.5">
          <Select disabled={readOnly} value={slot} onValueChange={setSlot}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaNamedSlot}
              className="h-7 min-w-0 flex-1 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SLOT_NAMES.map((s) => (
                <SelectItem key={s} value={s}>
                  {slotLabels[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={readOnly}
            className="h-7 px-2 text-xs"
            onClick={() => !readOnly && props.onSaveFragment?.({ nodeId: props.nodeId!, slot })}
          >
            {t.saveFragment}
          </Button>
        </div>
      </div>

      {/* Inline zh/en i18n Message Creator */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="font-semibold text-foreground">{t.inlineI18n}</span>
        <Input
          aria-label={t.ariaMessageKey}
          disabled={readOnly}
          readOnly={readOnly}
          value={msgKey}
          onChange={(e) => setMsgKey(e.target.value)}
          placeholder={t.messageKeyPlaceholder}
          className="h-7 font-mono text-xs"
        />
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
          <Input
            aria-label={t.ariaEnglishText}
            disabled={readOnly}
            readOnly={readOnly}
            value={msgEn}
            onChange={(e) => setMsgEn(e.target.value)}
            placeholder={t.enPlaceholder}
            className="h-7 text-xs"
          />
          <Input
            aria-label={t.ariaChineseText}
            disabled={readOnly}
            readOnly={readOnly}
            value={msgZh}
            onChange={(e) => setMsgZh(e.target.value)}
            placeholder="中文"
            className="h-7 text-xs"
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={readOnly || msgKey.trim() === ''}
          className="h-7 w-full text-xs"
          onClick={() => {
            if (readOnly || !msgKey.trim()) return
            props.onCreateMessage?.({ key: msgKey.trim(), en: msgEn, zh: msgZh })
            setMsgKey('')
          }}
        >
          {t.createMsgKey}
        </Button>
      </div>

      {/* Model Form Generator & Table Column Mapper */}
      {props.modelIds && props.modelIds.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
          <span className="font-semibold text-foreground">{t.modelGenerators}</span>
          <div className="flex gap-1.5">
            <Select disabled={readOnly} value={effectiveModel} onValueChange={setSelectedModel}>
              <SelectTrigger
                disabled={readOnly}
                size="sm"
                aria-label={t.ariaTargetModel}
                className="h-7 min-w-0 flex-1 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {props.modelIds.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              className="h-7 px-2 text-xs"
              onClick={() =>
                !readOnly && effectiveModel && props.onGenerateForm?.({ modelId: effectiveModel })
              }
            >
              {t.generateForm}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              className="h-7 px-2 text-xs"
              onClick={() =>
                !readOnly && effectiveModel && props.onMapColumns?.({ modelId: effectiveModel })
              }
            >
              {t.mapColumns}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Open in VS Code */}
      {vscodeUrl ? (
        <div className="border-t border-border pt-2">
          <Button asChild size="sm" variant="outline" className="h-7 w-full text-xs">
            <a href={vscodeUrl} data-testid="editor-open-vscode-link">
              {t.openInVscode}
            </a>
          </Button>
        </div>
      ) : null}
    </div>
  )
}
