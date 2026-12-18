import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '选项排布',
    en: 'Choice layout'
  },
  description:
    "Choice group layout. Cards sit in equal columns of at least 200px, the same columns for every group of one container; compact choices stay one wrapping row. Kept outside the layers so it wins over the radio group's own orientation utilities.",
  order: 450,
  rules: {
    '.ts-choices': {
      display: 'grid',
      'grid-template-columns': 'repeat(auto-fill, minmax(200px, 1fr))',
      'align-items': 'stretch',
      gap: 'var(--s3)'
    },
    '.ts-choices.ts-choices-compact': {
      display: 'flex',
      'flex-wrap': 'wrap',
      'align-items': 'center',
      gap: '2px var(--s4)'
    }
  }
})
