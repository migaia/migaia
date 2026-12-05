import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Page frame: heading, optional description, stacked content. */
export default definePart({
  component: 'PageLayout',
  escape: {
    reason: 'the page main landmark with its level-one heading',
    kind: 'primitive'
  },
  editor: {
    title: { zh: '订单页框架', en: 'Page Layout' },
    description: {
      zh: '包含页面主标题、副标题与内容区的标准页面壳层',
      en: 'Standard page frame with title, subtitle, and stacked content area'
    },
    category: { zh: '页面布局', en: 'Layout' },
    examples: [
      {
        title: { zh: '订单管理', en: 'Order Management' },
        description: {
          zh: '实时查看、筛选并处理商店订单',
          en: 'View, filter, and process store orders in real time'
        }
      }
    ],
    preview: { placeholder: false }
  },
  props: { title: 'string', description: 'string' },
  container: true
})

/** Shadcn-styled page shell. */
export function PageLayout(
  props: { title?: string; description?: string; children?: ReactNode } & IRootProps
) {
  return (
    <main
      {...props.attrs}
      style={props.style}
      className="mx-auto flex max-w-5xl flex-col gap-4 p-6 font-sans"
    >
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{props.title}</h1>
        <p hidden={!props.description} className="text-sm text-muted-foreground">
          {props.description}
        </p>
      </div>
      {props.children}
    </main>
  )
}
