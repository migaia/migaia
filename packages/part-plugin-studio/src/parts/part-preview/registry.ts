/**
 * Runtime component registry for `StudioPartPreview`: maps platform `shadcn:*` and `graphics:*`
 * part ids to their actual React components so palette hover cards, Material Center, and Map
 * Inspector render live real components instead of fake prop badges.
 */
import type { ComponentType } from 'react'
import {
  GraphicsBackdropBlur,
  GraphicsChartGlow,
  GraphicsDotGrid,
  GraphicsFocusGlow,
  GraphicsGradientField,
  GraphicsGrain,
  GraphicsNoiseField,
  GraphicsOrbitalField,
  GraphicsPivotGlow,
  GraphicsPulse,
  GraphicsRadialMap,
  GraphicsRipple,
  GraphicsSheen,
  GraphicsShimmer,
  GraphicsStarField,
  GraphicsTrail,
  GraphicsTransition,
  GraphicsVignette
} from '@migaia/part-plugin-graphics'
import { ShadcnAccordion } from '@migaia/part-plugin-shadcn/parts/accordion'
import { ShadcnAlert } from '@migaia/part-plugin-shadcn/parts/alert'
import { ShadcnAvatar } from '@migaia/part-plugin-shadcn/parts/avatar'
import { ShadcnBadge } from '@migaia/part-plugin-shadcn/parts/badge'
import { ShadcnBreadcrumb } from '@migaia/part-plugin-shadcn/parts/breadcrumb'
import { ShadcnButton } from '@migaia/part-plugin-shadcn/parts/button'
import { ShadcnCard } from '@migaia/part-plugin-shadcn/parts/card'
import { ShadcnCheckbox } from '@migaia/part-plugin-shadcn/parts/checkbox'
import { ShadcnEmpty } from '@migaia/part-plugin-shadcn/parts/empty'
import { ShadcnInput } from '@migaia/part-plugin-shadcn/parts/input'
import { ShadcnKbd } from '@migaia/part-plugin-shadcn/parts/kbd'
import { ShadcnLabel } from '@migaia/part-plugin-shadcn/parts/label'
import { ShadcnPagination } from '@migaia/part-plugin-shadcn/parts/pagination'
import { ShadcnProgress } from '@migaia/part-plugin-shadcn/parts/progress'
import { ShadcnRadioGroup } from '@migaia/part-plugin-shadcn/parts/radio-group'
import { ShadcnSection } from '@migaia/part-plugin-shadcn/parts/section'
import { ShadcnSelect } from '@migaia/part-plugin-shadcn/parts/select'
import { ShadcnSeparator } from '@migaia/part-plugin-shadcn/parts/separator'
import { ShadcnSkeleton } from '@migaia/part-plugin-shadcn/parts/skeleton'
import { ShadcnSlider } from '@migaia/part-plugin-shadcn/parts/slider'
import { ShadcnSpinner } from '@migaia/part-plugin-shadcn/parts/spinner'
import { ShadcnStack } from '@migaia/part-plugin-shadcn/parts/stack'
import { ShadcnSwitch } from '@migaia/part-plugin-shadcn/parts/switch'
import { ShadcnTabs } from '@migaia/part-plugin-shadcn/parts/tabs'
import { ShadcnText } from '@migaia/part-plugin-shadcn/parts/text'
import { ShadcnTextarea } from '@migaia/part-plugin-shadcn/parts/textarea'
import { ShadcnToggle } from '@migaia/part-plugin-shadcn/parts/toggle'

/** Generic previewable React component type. */
export type IPreviewPartComponent = ComponentType<Record<string, unknown>>

/** Built-in runtime part registry for live component previews. */
const PREVIEW_REGISTRY = new Map<string, IPreviewPartComponent>(
  Object.entries({
    'shadcn:accordion': ShadcnAccordion as IPreviewPartComponent,
    'shadcn:alert': ShadcnAlert as IPreviewPartComponent,
    'shadcn:avatar': ShadcnAvatar as IPreviewPartComponent,
    'shadcn:badge': ShadcnBadge as IPreviewPartComponent,
    'shadcn:breadcrumb': ShadcnBreadcrumb as IPreviewPartComponent,
    'shadcn:button': ShadcnButton as IPreviewPartComponent,
    'shadcn:card': ShadcnCard as IPreviewPartComponent,
    'shadcn:checkbox': ShadcnCheckbox as IPreviewPartComponent,
    'shadcn:empty': ShadcnEmpty as IPreviewPartComponent,
    'shadcn:input': ShadcnInput as IPreviewPartComponent,
    'shadcn:kbd': ShadcnKbd as IPreviewPartComponent,
    'shadcn:label': ShadcnLabel as IPreviewPartComponent,
    'shadcn:pagination': ShadcnPagination as IPreviewPartComponent,
    'shadcn:progress': ShadcnProgress as IPreviewPartComponent,
    'shadcn:radio-group': ShadcnRadioGroup as IPreviewPartComponent,
    'shadcn:section': ShadcnSection as IPreviewPartComponent,
    'shadcn:select': ShadcnSelect as IPreviewPartComponent,
    'shadcn:separator': ShadcnSeparator as IPreviewPartComponent,
    'shadcn:skeleton': ShadcnSkeleton as IPreviewPartComponent,
    'shadcn:slider': ShadcnSlider as IPreviewPartComponent,
    'shadcn:spinner': ShadcnSpinner as IPreviewPartComponent,
    'shadcn:stack': ShadcnStack as IPreviewPartComponent,
    'shadcn:switch': ShadcnSwitch as IPreviewPartComponent,
    'shadcn:tabs': ShadcnTabs as IPreviewPartComponent,
    'shadcn:text': ShadcnText as IPreviewPartComponent,
    'shadcn:textarea': ShadcnTextarea as IPreviewPartComponent,
    'shadcn:toggle': ShadcnToggle as IPreviewPartComponent,
    'graphics:backdrop-blur': GraphicsBackdropBlur as IPreviewPartComponent,
    'graphics:chart-glow': GraphicsChartGlow as IPreviewPartComponent,
    'graphics:dot-grid': GraphicsDotGrid as IPreviewPartComponent,
    'graphics:focus-glow': GraphicsFocusGlow as IPreviewPartComponent,
    'graphics:gradient-field': GraphicsGradientField as IPreviewPartComponent,
    'graphics:grain': GraphicsGrain as IPreviewPartComponent,
    'graphics:noise-field': GraphicsNoiseField as IPreviewPartComponent,
    'graphics:orbital-field': GraphicsOrbitalField as IPreviewPartComponent,
    'graphics:pivot-glow': GraphicsPivotGlow as IPreviewPartComponent,
    'graphics:pulse': GraphicsPulse as IPreviewPartComponent,
    'graphics:radial-map': GraphicsRadialMap as IPreviewPartComponent,
    'graphics:ripple': GraphicsRipple as IPreviewPartComponent,
    'graphics:sheen': GraphicsSheen as IPreviewPartComponent,
    'graphics:shimmer': GraphicsShimmer as IPreviewPartComponent,
    'graphics:star-field': GraphicsStarField as IPreviewPartComponent,
    'graphics:trail': GraphicsTrail as IPreviewPartComponent,
    'graphics:transition': GraphicsTransition as IPreviewPartComponent,
    'graphics:vignette': GraphicsVignette as IPreviewPartComponent
  })
)

/** Registers additional runtime components (e.g. project or library parts) for live preview. */
export function registerStudioPreviewParts(
  entries: Readonly<Record<string, IPreviewPartComponent>>
): void {
  for (const [id, comp] of Object.entries(entries)) {
    PREVIEW_REGISTRY.set(id, comp)
  }
}

/** Looks up a runtime component registered for `partId`, returning `undefined` if unavailable. */
export function resolveStudioPreviewPart(partId: string): IPreviewPartComponent | undefined {
  return PREVIEW_REGISTRY.get(partId)
}
