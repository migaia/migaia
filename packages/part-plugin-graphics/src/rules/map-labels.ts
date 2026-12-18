import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图标签',
    en: 'Relation map labels'
  },
  description: {
    zh: '显示多少名称、多长、放在哪里',
    en: 'How many names show, how long they are and where they sit'
  },
  rules: {
    count: {
      title: {
        zh: '除选中节点外最多显示几个名称',
        en: 'Names shown besides the selected node'
      },
      value: 10,
      min: 0,
      max: 60
    },
    characters: {
      title: {
        zh: '名称最多几个字符，超过就截断',
        en: 'Longest name in characters; longer ones are cut'
      },
      value: 24,
      min: 4,
      max: 80
    },
    font: {
      title: {
        zh: '字体',
        en: 'Font'
      },
      value: '11px system-ui, -apple-system, sans-serif'
    },
    characterWidth: {
      title: {
        zh: '每个字符估算宽度',
        en: 'Estimated width of a character'
      },
      value: 6.5,
      min: 3,
      max: 30,
      unit: 'px'
    },
    maxWidth: {
      title: {
        zh: '最大宽度',
        en: 'Widest label'
      },
      value: 160,
      min: 40,
      max: 600,
      unit: 'px'
    },
    height: {
      title: {
        zh: '高度',
        en: 'Height'
      },
      value: 16,
      min: 8,
      max: 60,
      unit: 'px'
    },
    padding: {
      title: {
        zh: '左右留白合计',
        en: 'Space at both sides together'
      },
      value: 10,
      min: 0,
      max: 60,
      unit: 'px'
    },
    gap: {
      title: {
        zh: '与节点的距离',
        en: 'Distance from the node'
      },
      value: 7,
      min: 0,
      max: 60,
      unit: 'px'
    },
    edge: {
      title: {
        zh: '与画面边缘的距离',
        en: 'Distance from the edge of the view'
      },
      value: 4,
      min: 0,
      max: 60,
      unit: 'px'
    },
    rise: {
      title: {
        zh: '比节点高出多少',
        en: 'How far above the node'
      },
      value: 8,
      min: -60,
      max: 60,
      unit: 'px'
    },
    hiddenNearEdge: {
      title: {
        zh: '节点离四边多近就不显示名称：上、右、下、左',
        en: 'Distance from the top, right, bottom and left edge within which a node shows no name'
      },
      value: [12, 20, 36, 8]
    },
    opacity: {
      background: {
        title: {
          zh: '底色不透明度',
          en: 'Background opacity'
        },
        value: 0.68,
        min: 0,
        max: 1
      },
      focusedBackground: {
        title: {
          zh: '选中节点的底色不透明度',
          en: 'Background opacity of the selected node'
        },
        value: 0.88,
        min: 0,
        max: 1
      },
      text: {
        title: {
          zh: '文字不透明度',
          en: 'Text opacity'
        },
        value: 0.85,
        min: 0,
        max: 1
      }
    }
  }
})
