/**
 * Shadcn passcode separator part (`shadcn:input-otp-separator`): a dash icon between groups of
 * `shadcn:input-otp-slot` parts.
 */
import { Minus } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnInputOtpSeparator`. */
type IShadcnInputOtpSeparatorProps = { readonly testId?: string } & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnInputOtpSeparator',
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:input-otp' }] },
    category: 'form',
    title: { zh: '验证码分隔', en: 'Passcode separator' },
    label: 'Passcode separator',
    description: { zh: '验证码分组之间的短横', en: 'Dash between groups of passcode slots.' },
    examples: [{ className: 'px-1', testId: 'shadcn-input-otp-separator' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Decorative dash between slot groups. */
export function ShadcnInputOtpSeparator(props: IShadcnInputOtpSeparatorProps) {
  return (
    <span
      role="separator"
      data-slot="input-otp-separator"
      className={`px-0.5 text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <Minus aria-hidden className="size-3" />
    </span>
  )
}
