/**
 * Surface token selects (`studio:surface-tokens`) in the appearance section: corner radius and
 * shadow chosen from the theme scale. The choice is a static utility class on the node
 * (`rounded-*`, `shadow-*`), so generated output carries no inline style.
 */
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Theme scale steps offered for both selects, largest last; `none` removes the surface. */
const SURFACE_STEPS = ['sm', 'md', 'lg', 'xl', 'none'] as const

/** Utility class prefix of each surface property. */
const SURFACE_PREFIX = { radius: 'rounded', shadow: 'shadow' } as const

/** Surface property a select edits. */
type ISurfaceProperty = keyof typeof SURFACE_PREFIX

/** Payload of the `change` event: the node's whole class list after the change. */
export type IStudioSurfaceTokensDetail = {
  readonly op: 'className'
  readonly value: string
}

/** Props accepted by `StudioSurfaceTokens`. */
export type IStudioSurfaceTokensProps = {
  /** Current class list of the selected node. */
  readonly nodeClassName?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onChange?: (detail: IStudioSurfaceTokensDetail) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioSurfaceTokens',
  examples: [{ nodeClassName: 'rounded-lg shadow-sm' }],
  editor: {
    title: { zh: '圆角与阴影', en: 'Radius and shadow' },
    description: {
      zh: '从主题刻度中选择节点的圆角和阴影',
      en: 'Picks the node corner radius and shadow from the theme scale'
    }
  },
  props: { nodeClassName: 'string', locale: 'string', readOnly: 'boolean' },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Step of `property` in a class list, or empty when none is set. */
export function surfaceStep(className: string, property: ISurfaceProperty): string {
  /** Utility prefix with its separator. */
  const prefix = `${SURFACE_PREFIX[property]}-`
  for (const token of className.split(/\s+/)) {
    /** Step named by the token. */
    const step = token.startsWith(prefix) ? token.slice(prefix.length) : ''
    if ((SURFACE_STEPS as readonly string[]).includes(step)) return step
  }
  return ''
}

/** Class list with the `property` step replaced by `step`. */
export function withSurfaceStep(
  className: string,
  property: ISurfaceProperty,
  step: string
): string {
  /** Utility prefix with its separator. */
  const prefix = `${SURFACE_PREFIX[property]}-`
  /** Tokens kept from the current list. */
  const kept = className
    .split(/\s+/)
    .filter(
      (token) =>
        token !== '' &&
        !(
          token.startsWith(prefix) &&
          (SURFACE_STEPS as readonly string[]).includes(token.slice(prefix.length))
        )
    )
  return [...kept, `${prefix}${step}`].join(' ')
}

/** Localized label of a scale step. */
function stepLabel(
  step: (typeof SURFACE_STEPS)[number],
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
) {
  if (step === 'sm') return t.tokenSm
  if (step === 'md') return t.tokenMd
  if (step === 'lg') return t.tokenLg
  if (step === 'xl') return t.tokenXl
  return t.tokenNone
}

/** Radius and shadow selects. */
export function StudioSurfaceTokens(props: IStudioSurfaceTokensProps) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Current class list. */
  const className = props.nodeClassName ?? ''
  return (
    <div {...(props.attrs as object)} style={props.style} className="grid grid-cols-2 gap-1.5">
      {(Object.keys(SURFACE_PREFIX) as ISurfaceProperty[]).map((property) => (
        <SurfaceSelect
          key={property}
          property={property}
          className={className}
          t={t}
          readOnly={props.readOnly === true}
          onChange={props.onChange}
        />
      ))}
    </div>
  )
}

/** Props of one surface select. */
type ISurfaceSelectProps = {
  readonly property: ISurfaceProperty
  /** Current class list of the node. */
  readonly className: string
  readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  readonly readOnly: boolean
  readonly onChange: IStudioSurfaceTokensProps['onChange']
}

/** Select of the radius or shadow step; a pick replaces the step in the class list. */
function SurfaceSelect(props: ISurfaceSelectProps) {
  const { property, className, t } = props
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] text-muted-foreground">
        {property === 'radius' ? t.styleRadius : t.styleShadow}
      </span>
      <Select
        disabled={props.readOnly}
        value={surfaceStep(className, property) || undefined}
        onValueChange={(step) =>
          props.onChange?.({ op: 'className', value: withSurfaceStep(className, property, step) })
        }
      >
        <SelectTrigger
          size="sm"
          data-testid={property === 'radius' ? 'style-radius' : 'style-shadow'}
          className="h-7 text-xs"
        >
          <SelectValue placeholder="—" />
        </SelectTrigger>
        <SelectContent>
          {SURFACE_STEPS.map((step) => (
            <SelectItem key={step} value={step} className="text-xs">
              {stepLabel(step, t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}
