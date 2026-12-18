import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图手势',
    en: 'Relation map gestures'
  },
  description: {
    zh: '点、双击、拖动、滚轮各做什么；动作按顺序执行：select 选中并通知页面，fly 移近节点，neighbours 只留相邻节点，open 打开',
    en: 'What a click, double click, drag and wheel do. Actions run in order: select marks the node and tells the page, fly moves in on it, neighbours keeps only its neighbours, open opens it'
  },
  rules: {
    click: {
      title: {
        zh: '点节点',
        en: 'Click on a node'
      },
      value: ['fly', 'select'],
      options: ['select', 'fly', 'neighbours', 'open']
    },
    doubleClick: {
      title: {
        zh: '双击节点',
        en: 'Double click on a node'
      },
      value: ['neighbours', 'select', 'open'],
      options: ['select', 'fly', 'neighbours', 'open']
    },
    neighbourDepth: {
      title: {
        zh: '只留相邻节点时留几层',
        en: 'Steps kept around a node by the neighbours action'
      },
      value: 1,
      min: 1,
      max: 3
    },
    drag: {
      title: {
        zh: '拖动',
        en: 'Drag'
      },
      value: 'rotate',
      options: ['rotate', 'pan']
    },
    shiftDrag: {
      title: {
        zh: '按住 Shift 或右键拖动',
        en: 'Drag with Shift or the right button'
      },
      value: 'pan',
      options: ['rotate', 'pan']
    },
    rotateSpeed: {
      title: {
        zh: '旋转速度',
        en: 'Rotation speed'
      },
      value: 0.008,
      min: 0.0005,
      max: 0.1,
      unit: 'rad/px'
    },
    panSpeed: {
      title: {
        zh: '平移速度',
        en: 'Pan speed'
      },
      value: 0.35,
      min: 0.01,
      max: 5
    },
    dragAfter: {
      title: {
        zh: '移动多少算拖动，而不是点击',
        en: 'Movement that makes a press a drag instead of a click'
      },
      value: 2,
      min: 0,
      max: 30,
      unit: 'px'
    },
    wheelSpeed: {
      title: {
        zh: '滚轮缩放速度',
        en: 'Wheel zoom speed'
      },
      value: 0.25,
      min: 0.01,
      max: 5
    },
    wheelNeedsFocus: {
      title: {
        zh: '先点过地图，或按住 Ctrl 或 Command，滚轮才缩放',
        en: 'The wheel zooms only after a click on the map, or with Ctrl or Command held'
      },
      value: true
    },
    reach: {
      title: {
        zh: '离节点多近也算点中',
        en: 'Distance from a node that still counts as a hit'
      },
      value: 16,
      min: 0,
      max: 60,
      unit: 'px'
    }
  }
})
