/**
 * Shadcn icon part (`shadcn:icon`): one decorative lucide glyph, picked by `name` from the fixed
 * list below. Metadata places it inside a button, a link or a row; the glyph is hidden from
 * assistive technology, so the surrounding part carries the accessible name.
 */
import type { ComponentType, SVGProps } from 'react'
import { Search } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnIcon`. */
type IShadcnIconProps = {
  readonly name?: string
  readonly testId?: string
} & IRootProps

/**
 * Glyphs by name. The part declares exactly these keys as `name` options; add a glyph here and to
 * the options together when metadata needs a new one.
 */
const ICONS: Readonly<Record<string, ComponentType<SVGProps<SVGSVGElement>>>> = {
  search: Search
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnIcon',
  props: {
    name: { type: 'string', options: ['search'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '图标', en: 'Icon' },
    label: 'Icon',
    description: {
      zh: '一个装饰性图标，由所在的按钮或链接提供可读名称',
      en: 'One decorative glyph; the surrounding button or link carries the accessible name.'
    },
    examples: [{ name: 'search', className: 'size-4', testId: 'shadcn-icon' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Decorative glyph for `name`; renders nothing when the name is not in the list. */
export function ShadcnIcon(props: IShadcnIconProps) {
  /** Requested glyph name; empty when unset. */
  const name = props.name ?? ''
  /** Glyph component, read only from the table's own keys so prototype names miss. */
  const Glyph = Object.hasOwn(ICONS, name) ? ICONS[name] : undefined
  if (Glyph === undefined) return null
  return (
    <Glyph
      data-slot="icon"
      aria-hidden="true"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    />
  )
}
