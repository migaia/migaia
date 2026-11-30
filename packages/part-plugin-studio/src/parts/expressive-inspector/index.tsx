/**
 * Expressive Inspector Panel (`studio:expressive-inspector`): visual Flex/Grid & per-breakpoint
 * `responsive` layout controls (§1.1–1.2), typed data binding tree picker & inline zh/en `$t`
 * editor (§1.3, §1.6), Model Form / Table Column generators (§1.4–1.5), named slot & fragment
 * extraction (§1.9), inline TS code & VS Code link (§1.8), and node `states` + preview toggle
 * (§1.10).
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
import { definePart, type IRootProps } from '@migaia/part-host'
import { buildVscodeFileUrl } from '../../studio-helpers/expressive-ops.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'

/** Breakpoints supported in the Responsive Layout editor. */
const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const
/** Supported visual interaction & data states. */
const NODE_STATES = ['hover', 'focus', 'disabled', 'loading', 'empty'] as const
/** Standard spacing token scale for gap / padding / margin. */
const SPACE_TOKENS = ['0', '2', '4', '6', '8', '12', '16', '24'] as const
/** Named slot presets for container/overlay insertion. */
const SLOT_NAMES = ['default', 'header', 'footer', 'trigger', 'content'] as const

/** Props accepted by `StudioExpressiveInspector`. */
export type IStudioExpressiveInspectorProps = {
  readonly nodeId?: string
  readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
  readonly locale?: 'en' | 'zh'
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

/** Visual expressiveness editor for responsive layout, states, i18n, model forms, and VS Code link. */
export function StudioExpressiveInspector(props: IStudioExpressiveInspectorProps) {
  const locale: 'en' | 'zh' = props.locale === 'zh' ? 'zh' : 'en'
  const isZh = locale === 'zh'
  const t = studioMessages[locale]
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
  const [bp, setBp] = useState<string>(props.deviceWidth ?? 'desktop')
  const [display, setDisplay] = useState('flex')
  const [direction, setDirection] = useState('column')
  const [gap, setGap] = useState('4')
  const [columns, setColumns] = useState('1fr 1fr')
  const [activeState, setActiveState] = useState<string>('hover')
  const [stateClass, setStateClass] = useState('')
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
      {/* Responsive & Visual Layout (§1.1–1.2) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-foreground">
            {isZh ? '响应式布局' : 'Responsive Layout'}
          </span>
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
        <div className="grid grid-cols-2 gap-1.5">
          <Select value={display} onValueChange={setDisplay}>
            <SelectTrigger size="sm" aria-label="Layout display" className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="flex">flex</SelectItem>
              <SelectItem value="grid">grid</SelectItem>
              <SelectItem value="block">block</SelectItem>
            </SelectContent>
          </Select>
          <Select value={direction} onValueChange={setDirection}>
            <SelectTrigger size="sm" aria-label="Flex direction" className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="row">row</SelectItem>
              <SelectItem value="column">column</SelectItem>
            </SelectContent>
          </Select>
          <Select value={gap} onValueChange={setGap}>
            <SelectTrigger size="sm" aria-label="Layout gap token" className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPACE_TOKENS.map((t) => (
                <SelectItem key={t} value={t}>
                  gap-{t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            aria-label="Grid columns"
            value={columns}
            onChange={(e) => setColumns(e.target.value)}
            placeholder="1fr 1fr"
            className="h-7 font-mono text-xs"
          />
        </div>
        <StudioTip
          name={isZh ? '应用断点布局' : 'Apply Responsive Layout'}
          description="Save Flex/Grid rules into node.responsive"
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 w-full text-xs"
            onClick={() =>
              props.onResponsiveChange?.({
                breakpoint: bp,
                layout: { display, direction, gap: `${Number(gap) * 4}px`, columns }
              })
            }
          >
            {`${t.applyToBreakpoint} ${bpLabels[bp as (typeof BREAKPOINTS)[number]] ?? bp}`}
          </Button>
        </StudioTip>
      </div>

      {/* States & Variants + Overlay Preview (§1.9–1.10) */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="font-semibold text-foreground">
          {isZh ? '交互与数据状态' : 'States & Preview'}
        </span>
        <div className="flex flex-wrap gap-1">
          {NODE_STATES.map((st) => (
            <StudioTip key={st} name={stateLabels[st]} description={stateLabels[st]}>
              <Button
                type="button"
                size="sm"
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
            </StudioTip>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input
            aria-label="State className"
            value={stateClass}
            onChange={(e) => setStateClass(e.target.value)}
            placeholder={t.stateClassPlaceholder}
            className="h-7 min-w-0 flex-1 font-mono text-xs"
          />
          <StudioTip name="Apply State" description="Write className into node.states">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => props.onStateChange?.({ state: activeState, className: stateClass })}
            >
              {isZh ? '保存' : 'Set'}
            </Button>
          </StudioTip>
        </div>
        <div className="flex items-center gap-1.5">
          <StudioTip
            name={isZh ? '浮层预览' : 'Overlay Preview'}
            description="Toggle dialog/drawer open preview on canvas"
          >
            <Button
              type="button"
              size="sm"
              variant={overlayOpen ? 'secondary' : 'outline'}
              className="h-7 flex-1 text-xs"
              onClick={() => {
                const next = !overlayOpen
                setOverlayOpen(next)
                props.onOverlayPreviewChange?.(next)
              }}
            >
              {overlayOpen
                ? isZh
                  ? '关闭浮层预览'
                  : 'Close Overlay'
                : isZh
                  ? '预览浮层打开'
                  : 'Preview Overlay'}
            </Button>
          </StudioTip>
          <Select value={slot} onValueChange={setSlot}>
            <SelectTrigger size="sm" aria-label="Named slot" className="h-7 w-24 text-xs">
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
          <StudioTip name="Save as Fragment" description="Extract selection into reusable fragment">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => props.onSaveFragment?.({ nodeId: props.nodeId!, slot })}
            >
              {isZh ? '存为片段' : 'Fragment'}
            </Button>
          </StudioTip>
        </div>
      </div>

      {/* Inline zh/en i18n Message Creator (§1.6) */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="font-semibold text-foreground">
          {isZh ? '内联多语言 ($t)' : 'Inline i18n ($t)'}
        </span>
        <Input
          aria-label="Message key"
          value={msgKey}
          onChange={(e) => setMsgKey(e.target.value)}
          placeholder="key (e.g. orders.title)"
          className="h-7 font-mono text-xs"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <Input
            aria-label="English text"
            value={msgEn}
            onChange={(e) => setMsgEn(e.target.value)}
            placeholder="EN text"
            className="h-7 text-xs"
          />
          <Input
            aria-label="Chinese text"
            value={msgZh}
            onChange={(e) => setMsgZh(e.target.value)}
            placeholder="中文文案"
            className="h-7 text-xs"
          />
        </div>
        <StudioTip name="Create $t Key" description="Add bilingual message key and bind">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={msgKey.trim() === ''}
            className="h-7 w-full text-xs"
            onClick={() => {
              if (!msgKey.trim()) return
              props.onCreateMessage?.({ key: msgKey.trim(), en: msgEn, zh: msgZh })
              setMsgKey('')
            }}
          >
            {isZh ? '创建并绑定 $t' : 'Create $t Key'}
          </Button>
        </StudioTip>
      </div>

      {/* Model Form Generator & Table Column Mapper (§1.4–1.5) */}
      {props.modelIds && props.modelIds.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
          <span className="font-semibold text-foreground">
            {isZh ? '模型驱动生成' : 'Model Generators'}
          </span>
          <div className="flex gap-1.5">
            <Select value={effectiveModel} onValueChange={setSelectedModel}>
              <SelectTrigger
                size="sm"
                aria-label="Target model"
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
            <StudioTip name="Generate Form" description="Scaffold validated form fields from model">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  effectiveModel && props.onGenerateForm?.({ modelId: effectiveModel })
                }
              >
                {isZh ? '生成表单' : 'Form'}
              </Button>
            </StudioTip>
            <StudioTip name="Map Columns" description="Generate DataTable columns from model">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => effectiveModel && props.onMapColumns?.({ modelId: effectiveModel })}
              >
                {isZh ? '映射列' : 'Cols'}
              </Button>
            </StudioTip>
          </div>
        </div>
      ) : null}

      {/* Open in VS Code (§1.8) */}
      {vscodeUrl ? (
        <div className="border-t border-border pt-2">
          <StudioTip
            name="Open in VS Code"
            description="Open this file directly in your local VS Code"
          >
            <Button asChild size="sm" variant="outline" className="h-7 w-full text-xs">
              <a href={vscodeUrl} data-testid="editor-open-vscode-link">
                {isZh ? '在 VS Code 中打开' : 'Open in VS Code'}
              </a>
            </Button>
          </StudioTip>
        </div>
      ) : null}
    </div>
  )
}
