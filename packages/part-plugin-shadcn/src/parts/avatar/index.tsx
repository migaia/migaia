/**
 * Shared shadcn Avatar part (`shadcn:avatar`) backed by Radix Avatar with image and fallback
 * initials.
 */
import * as AvatarPrimitive from '@radix-ui/react-avatar'
import { definePart, type IRootProps } from '@migaia/part-host'
import { ownEntry, testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed avatar size presets. */
type IAvatarSize = 'sm' | 'default' | 'lg'

/** Props accepted by `ShadcnAvatar`. */
type IShadcnAvatarProps = {
  readonly src?: string
  readonly alt?: string
  readonly fallback?: string
  readonly size?: IAvatarSize
  readonly testId?: string
} & IRootProps

/** Tailwind dimension classes keyed by avatar size preset. */
const SIZE_CLASSES: Readonly<Record<IAvatarSize, string>> = {
  sm: 'size-6 text-[10px]',
  default: 'size-8 text-xs',
  lg: 'size-10 text-sm'
}

export default definePart({
  escape: { reason: 'wraps Radix Avatar', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAvatar',
  marker: 'attrs',
  props: {
    src: 'string',
    alt: 'string',
    fallback: 'string',
    size: { type: 'string', options: ['sm', 'default', 'lg'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '头像', en: 'Avatar' },
    label: 'Avatar',
    description: {
      zh: '展示用户头像或首字母缩写',
      en: 'Circular user avatar with automatic initials fallback.'
    },
    examples: [
      {
        fallback: { zh: '林', en: 'LW' },
        alt: { zh: '林薇', en: 'Lin Wei' },
        size: 'default'
      },
      {
        src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
        className: 'ring-2',
        testId: 'shadcn-avatar'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Avatar rendering an optional image and fallback initials badge. */
export function ShadcnAvatar(props: IShadcnAvatarProps) {
  /** Resolved dimension class for the active avatar size. */
  const sizeClass = ownEntry(SIZE_CLASSES, props.size) ?? SIZE_CLASSES.default
  /** Fallback text derived from explicit fallback or alt initials. */
  const fallbackText = props.fallback ?? (props.alt ? props.alt.slice(0, 2).toUpperCase() : '?')
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={`relative flex shrink-0 overflow-hidden rounded-full bg-muted ${sizeClass} ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      <AvatarPrimitive.Image
        data-slot="avatar-image"
        src={props.src}
        alt={props.alt ?? ''}
        className="aspect-square size-full object-cover"
      />
      <AvatarPrimitive.Fallback
        data-slot="avatar-fallback"
        className="flex size-full items-center justify-center rounded-full bg-muted font-medium text-muted-foreground"
      >
        {fallbackText}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
