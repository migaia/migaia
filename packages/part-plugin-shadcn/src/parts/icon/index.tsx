/**
 * Shadcn icon part (`shadcn:icon`): one decorative lucide glyph, picked by `name` from the fixed
 * list in `icon-glyphs.ts`. Metadata places it inside a button, a link or a row; the glyph is
 * hidden from assistive technology, so the surrounding part carries the accessible name.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { iconGlyph } from '../../icon-glyphs.ts'

/** Props accepted by `ShadcnIcon`. */
type IShadcnIconProps = {
  readonly name?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:menu-row'],
  component: 'ShadcnIcon',
  props: {
    name: {
      type: 'string',
      options: [
        'search',
        'chevrons',
        'chevron-right',
        'close',
        'undo',
        'redo',
        'info',
        'plus',
        'trash',
        'back',
        'dashboard',
        'users',
        'sliders',
        'palette',
        'logic',
        'layout',
        'languages',
        'audit',
        'settings',
        'projects',
        'map',
        'box',
        'package',
        'database',
        'rocket',
        'history',
        'org',
        'user',
        'shield',
        'logout',
        'open',
        'panel'
      ]
    },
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
  /** Glyph component for the requested name. */
  const Glyph = iconGlyph(props.name)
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
