import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图颜色',
    en: 'Relation map colours'
  },
  description: {
    zh: '深色、浅色外观下各类节点的颜色；项目和选中节点用主题强调色',
    en: 'Colour of each node kind on dark and light backgrounds; the project and the selection use the theme accent'
  },
  rules: {
    dark: {
      title: {
        zh: '深色背景',
        en: 'Dark background'
      },
      value: {
        page: '#61b8fa',
        part: '#ad85fa',
        fragment: '#c78ff0',
        layout: '#52cceb',
        store: '#47d6a3',
        derive: '#57e0cc',
        model: '#f5bd52',
        context: '#8594fa',
        resource: '#fa8f5c',
        effect: '#f570a3',
        hook: '#e075e0',
        helper: '#a3db5c',
        theme: '#f5d661',
        style: '#e6a880',
        rules: '#bdc780',
        errors: '#f56b6b',
        messages: '#70c7f5',
        node: '#8ab3e6'
      }
    },
    light: {
      title: {
        zh: '浅色背景',
        en: 'Light background'
      },
      value: {
        page: '#1f73d9',
        part: '#7547d1',
        fragment: '#8c52c2',
        layout: '#1485ad',
        store: '#148f61',
        derive: '#0f9485',
        model: '#c27a0f',
        context: '#4d5cd1',
        resource: '#cc521f',
        effect: '#c7336b',
        hook: '#a838a8',
        helper: '#57941f',
        theme: '#b88f14',
        style: '#9e5c33',
        rules: '#6b7524',
        errors: '#c72e2e',
        messages: '#297ac2',
        node: '#4770ad'
      }
    },
    lightAbove: {
      title: {
        zh: '背景亮度超过多少算浅色',
        en: 'Background brightness above which the light colours apply'
      },
      value: 0.55,
      min: 0,
      max: 1
    },
    dimmed: {
      share: {
        title: {
          zh: '未选中节点保留多少原色',
          en: 'Share of its colour a dimmed node keeps'
        },
        value: 0.35,
        min: 0,
        max: 1
      },
      opacity: {
        title: {
          zh: '未选中节点的不透明度',
          en: 'Opacity of a dimmed node'
        },
        value: 0.4,
        min: 0,
        max: 1
      }
    }
  }
})
