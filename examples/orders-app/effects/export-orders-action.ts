import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Route action effect recording the latest fulfillment sheet export summary. */
export function runExportOrdersAction(ctx: IEffectContext): string {
  const label = typeof ctx.detail === 'string' && ctx.detail !== '' ? ctx.detail : 'csv'
  const summary = `export:${label}`
  ctx.stores['fulfillment-state'].setField?.('lastExport', summary)
  return summary
}

export default defineEffect({
  title: { zh: '导出履约清单', en: 'Export Fulfillment Sheet' },
  description: {
    zh: '执行履约清单导出并将最新导出摘要写入履约工作台状态。',
    en: 'Runs the fulfillment export action and records the latest export summary.'
  },
  run: 'runExportOrdersAction',
  reads: [],
  writes: ['fulfillment-state'],
  resources: []
})
