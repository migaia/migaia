import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '选项排布',
    en: 'Choice layout'
  },
  description: {
    zh: '选项的排列：卡片等宽成列，每列至少 200px，同一容器里每组的列都对齐；简短选项排成一行，放不下就换行。放在样式层之外，才能盖过单选组自带的方向样式。',
    en: "Choice group layout. Cards sit in equal columns of at least 200px, the same columns for every group of one container; compact choices stay one wrapping row. Kept outside the layers so it wins over the radio group's own orientation utilities."
  },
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
