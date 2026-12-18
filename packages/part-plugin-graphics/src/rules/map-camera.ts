import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图镜头',
    en: 'Relation map camera'
  },
  description: {
    zh: '开始时从哪里看、能拉多近多远、移动多快',
    en: 'Where the view starts, how near and far it may go, and how fast it moves'
  },
  rules: {
    yaw: {
      title: {
        zh: '开始时的水平角度',
        en: 'Starting horizontal angle'
      },
      value: 0.45,
      min: -6.3,
      max: 6.3,
      unit: 'rad'
    },
    pitch: {
      title: {
        zh: '开始时的俯视角度',
        en: 'Starting downward angle'
      },
      value: 0.28,
      min: -1.35,
      max: 1.35,
      unit: 'rad'
    },
    steepest: {
      title: {
        zh: '最大俯视角度',
        en: 'Steepest angle'
      },
      value: 1.35,
      min: 0,
      max: 1.5,
      unit: 'rad'
    },
    distance: {
      title: {
        zh: '开始时的距离',
        en: 'Starting distance'
      },
      value: 220,
      min: 45,
      max: 1200
    },
    nearest: {
      title: {
        zh: '放大时最近距离',
        en: 'Nearest distance when zooming in'
      },
      value: 45,
      min: 10,
      max: 400
    },
    farthest: {
      title: {
        zh: '缩小时最远距离',
        en: 'Farthest distance when zooming out'
      },
      value: 1200,
      min: 100,
      max: 1900
    },
    zoomStep: {
      title: {
        zh: '点一次放大或缩小按钮移动多少',
        en: 'Distance one press of a zoom button moves'
      },
      value: 32,
      min: 1,
      max: 400
    },
    nodeDistance: {
      title: {
        zh: '看单个节点时的距离',
        en: 'Distance when looking at one node'
      },
      value: 115,
      min: 20,
      max: 600
    },
    margin: {
      title: {
        zh: '最外侧节点四周留的空间',
        en: 'Room kept around the outermost node'
      },
      value: 6,
      min: 0,
      max: 60
    },
    fieldOfView: {
      title: {
        zh: '视野角度',
        en: 'Field of view'
      },
      value: 45,
      min: 15,
      max: 100,
      unit: 'deg'
    },
    near: {
      title: {
        zh: '比这更近的不画',
        en: 'Nothing nearer than this is drawn'
      },
      value: 1,
      min: 0.1,
      max: 40
    },
    far: {
      title: {
        zh: '比这更远的不画',
        en: 'Nothing farther than this is drawn'
      },
      value: 2000,
      min: 500,
      max: 20000
    },
    flySpeed: {
      title: {
        zh: '移向目标时每帧走完剩余路程的比例',
        en: 'Share of the remaining way covered per frame when moving to a target'
      },
      value: 0.16,
      min: 0.01,
      max: 1
    },
    arriveWithin: {
      title: {
        zh: '离目标多近算到达',
        en: 'How near the target counts as arrived'
      },
      value: 0.25,
      min: 0.01,
      max: 10
    }
  }
})
