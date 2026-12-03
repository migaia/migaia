/** Shared shadcn AspectRatio part (`shadcn:aspect-ratio`) backed by Radix AspectRatio. */
import type { ReactNode } from 'react'
import * as AspectRatioPrimitive from '@radix-ui/react-aspect-ratio'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAspectRatio`. */
type IShadcnAspectRatioProps = {
  readonly ratio?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AspectRatio', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAspectRatio',
  container: true,
  props: {
    ratio: 'number',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'layout',
    title: { zh: '比例容器', en: 'Aspect Ratio' },
    label: 'Aspect Ratio',
    description: {
      zh: '按固定宽高比约束内容的容器',
      en: 'Constrains child media or layouts to a fixed width-to-height ratio.'
    },
    examples: [{ testId: 'shadcn-aspect-ratio', ratio: 1.777 }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix AspectRatio container preserving child proportions. */
export function ShadcnAspectRatio(props: IShadcnAspectRatioProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <AspectRatioPrimitive.Root
      ratio={props.ratio && props.ratio > 0 ? props.ratio : 16 / 9}
      data-slot="aspect-ratio"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.children}
    </AspectRatioPrimitive.Root>
  )
}
