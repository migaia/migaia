import { defineStore } from '@migaia/part-host'

/** State tracking bulk order CSV import progress and cancellation status. */
export type IImportState = {
  readonly phase: 'idle' | 'uploading' | 'done' | 'aborted' | 'error'
  readonly summary: string
}

/** Initial bulk order import state. */
export const initialImportState: IImportState = {
  phase: 'idle',
  summary: ''
}

export default defineStore({
  title: { zh: '批量导入状态', en: 'Bulk Import State' },
  description: {
    zh: '追踪订单批次上传的当前阶段与传输摘要。',
    en: 'Tracks the current phase and transfer summary of bulk order batch uploads.'
  },
  initial: 'initialImportState',
  scope: 'app'
})
