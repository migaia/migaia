/**
 * Layer extras section table: the inspector sections in order, each with its node layer, test id,
 * title message, whether a button applies it, and its fields with their controls and messages.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { ExtrasSection } from './extras-apply.ts'

/** Message key of a catalog text (both locales share the keys). */
export type IMessageKey = keyof (typeof studioMessages)['en']

/** Control of a field: a text input, a number input, a select or a switch. */
const ExtrasControl = {
  text: 'text',
  number: 'number',
  select: 'select',
  switch: 'switch'
} as const

type ExtrasControl = keyof typeof ExtrasControl

/** One field of a section: its name, control, label and, for a text input, its placeholder. */
export type IFieldSpec = {
  readonly field: string
  readonly control: ExtrasControl
  readonly label: IMessageKey
  readonly hint?: IMessageKey
}

/** One section: its layer, test id, title, whether a button applies it, and its fields. */
export type ISectionSpec = {
  readonly key: ExtrasSection
  readonly testId: string
  readonly title: IMessageKey
  readonly hasApply: boolean
  readonly fields: readonly IFieldSpec[]
}

/** Sections in inspector order. Motion applies as soon as a field commits, the others on a button. */
export const SECTIONS: readonly ISectionSpec[] = [
  {
    key: 'motion',
    testId: 'inspector-motion',
    title: 'motionTitle',
    hasApply: false,
    fields: [
      { field: 'motionPreset', control: 'select', label: 'motionPreset' },
      { field: 'motionDuration', control: 'number', label: 'motionDuration' }
    ]
  },
  {
    key: 'hooks',
    testId: 'inspector-hooks',
    title: 'hooksTitle',
    hasApply: true,
    fields: [
      { field: 'hookName', control: 'text', label: 'hookName', hint: 'hookNamePlaceholder' },
      { field: 'hookInterval', control: 'number', label: 'hookInterval' }
    ]
  },
  {
    key: 'form',
    testId: 'inspector-form',
    title: 'formTitle',
    hasApply: true,
    fields: [
      { field: 'formModel', control: 'text', label: 'formModel', hint: 'formModelPlaceholder' },
      { field: 'formEngine', control: 'select', label: 'formEngine' },
      { field: 'formLeavePrompt', control: 'switch', label: 'formLeavePrompt' }
    ]
  },
  {
    key: 'when',
    testId: 'inspector-when',
    title: 'whenTitle',
    hasApply: true,
    fields: [
      { field: 'whenStore', control: 'text', label: 'whenStore', hint: 'whenStorePlaceholder' },
      { field: 'whenField', control: 'text', label: 'whenField', hint: 'whenFieldPlaceholder' }
    ]
  },
  {
    key: 'template',
    testId: 'inspector-template',
    title: 'templateTitle',
    hasApply: true,
    fields: [
      { field: 'tplStore', control: 'text', label: 'tplRowsStore', hint: 'tplStorePlaceholder' },
      { field: 'tplField', control: 'text', label: 'tplRowsField', hint: 'tplFieldPlaceholder' },
      { field: 'tplItemKey', control: 'text', label: 'tplItemKey', hint: 'tplItemKeyPlaceholder' },
      { field: 'tplRowSubscribe', control: 'switch', label: 'tplRowSubscribe' }
    ]
  }
]

export default defineHelper({})
