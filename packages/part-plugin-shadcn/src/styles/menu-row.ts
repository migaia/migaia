import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '菜单行',
    en: 'Menu row'
  },
  description: {
    zh: '菜单行：下拉菜单里的操作（新建、设置、退出），样式与侧边导航的行一致，图标和文字与上方的链接行对齐。放在样式层之外，才能盖过按钮自带的样式。',
    en: 'Menu rows: actions in a dropdown menu (create, settings, sign out) drawn like side-navigation rows, so their glyphs and labels line up with the link rows above them. Kept outside the layers so it wins over the base button utilities.'
  },
  order: 440,
  rules: {
    "[data-slot='button'].ts-menu-row": {
      'justify-content': 'flex-start',
      gap: '10px',
      width: '100%',
      height: 'auto',
      'min-height': '34px',
      padding: '0 10px',
      border: '0',
      'border-radius': 'var(--r-ctl)',
      background: 'transparent',
      'box-shadow': 'none',
      color: 'var(--text-2)',
      'font-size': '13.5px',
      'font-weight': '500'
    },
    "[data-slot='button'].ts-menu-row:hover": {
      background: 'var(--surface)',
      color: 'var(--text)'
    },
    "[data-slot='button'].ts-menu-row [data-slot='icon']": {
      width: '16px',
      height: '16px',
      'stroke-width': '1.75',
      color: 'var(--text-3)'
    }
  }
})
