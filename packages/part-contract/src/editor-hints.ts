/** Material categories and editor control hints shared by catalog command schemas. */

/** Broad categories used to organize catalog materials in the console and palette. */
export const MaterialCategory = {
  component: 'component',
  layout: 'layout',
  data: 'data',
  logic: 'logic',
  style: 'style',
  navigation: 'navigation',
  feedback: 'feedback',
  form: 'form',
  chart: 'chart',
  media: 'media',
  other: 'other'
} as const

/** One material category. */
export type MaterialCategory = keyof typeof MaterialCategory

/** Editor control hint kinds for schema-driven inspectors. */
export const EditorControl = {
  text: 'text',
  textarea: 'textarea',
  number: 'number',
  boolean: 'boolean',
  select: 'select',
  color: 'color',
  json: 'json',
  asset: 'asset'
} as const

/** One editor control hint kind. */
export type EditorControl = keyof typeof EditorControl
