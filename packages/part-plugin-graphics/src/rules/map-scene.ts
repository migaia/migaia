import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图画面',
    en: 'Relation map scene'
  },
  description: {
    zh: '灯光、雾、地面圆环、连线和箭头',
    en: 'Lights, fog, ground rings, lines and arrows'
  },
  rules: {
    ambientLight: {
      title: {
        zh: '环境光强度',
        en: 'Ambient light strength'
      },
      value: 0.72,
      min: 0,
      max: 5
    },
    lights: {
      title: {
        zh: '定向灯：颜色、强度、从哪里照过来',
        en: 'Directional lights: colour, strength and where they shine from'
      },
      value: [
        {
          color: '#ffffff',
          strength: 0.75,
          from: [110, 150, 130]
        },
        {
          color: '#aaccff',
          strength: 0.35,
          from: [-120, -60, -100]
        }
      ]
    },
    fog: {
      title: {
        zh: '远处变淡的程度',
        en: 'How quickly distant nodes fade'
      },
      value: 0.0009,
      min: 0,
      max: 0.1
    },
    ground: {
      height: {
        title: {
          zh: '地面圆环的高度',
          en: 'Height of the ground rings'
        },
        value: -28,
        min: -400,
        max: 400
      },
      opacity: {
        title: {
          zh: '地面圆环不透明度',
          en: 'Opacity of the ground rings'
        },
        value: 0.28,
        min: 0,
        max: 1
      },
      segments: {
        title: {
          zh: '圆环由几段线组成',
          en: 'Line segments of a ring'
        },
        value: 64,
        min: 8,
        max: 256
      }
    },
    sphere: {
      segments: {
        title: {
          zh: '球体的横、竖分段',
          en: 'Sphere segments across and down'
        },
        value: [16, 12]
      },
      shininess: {
        title: {
          zh: '反光程度',
          en: 'Shininess'
        },
        value: 48,
        min: 0,
        max: 200
      },
      shine: {
        title: {
          zh: '反光颜色',
          en: 'Shine colour'
        },
        value: '#99aacc'
      }
    },
    lines: {
      opacity: {
        title: {
          zh: '连线不透明度',
          en: 'Line opacity'
        },
        value: 0.9,
        min: 0,
        max: 1
      },
      opacityWithSelection: {
        title: {
          zh: '有选中节点时的连线不透明度',
          en: 'Line opacity while a node is selected'
        },
        value: 0.8,
        min: 0,
        max: 1
      }
    },
    flat: {
      lineOpacity: {
        title: {
          zh: '平面画法的连线不透明度',
          en: 'Line opacity of the flat drawing used without 3D'
        },
        value: 0.45,
        min: 0,
        max: 1
      },
      focusedLineOpacity: {
        title: {
          zh: '平面画法中相关连线的不透明度',
          en: 'Opacity of related lines in the flat drawing'
        },
        value: 0.9,
        min: 0,
        max: 1
      },
      smallestNode: {
        title: {
          zh: '平面画法的最小节点',
          en: 'Smallest node of the flat drawing'
        },
        value: 2,
        min: 0.5,
        max: 20,
        unit: 'px'
      }
    },
    arrows: {
      radius: {
        title: {
          zh: '箭头半径',
          en: 'Arrow radius'
        },
        value: 0.95,
        min: 0.1,
        max: 20
      },
      length: {
        title: {
          zh: '箭头长度',
          en: 'Arrow length'
        },
        value: 2.8,
        min: 0.1,
        max: 40
      },
      sides: {
        title: {
          zh: '箭头的面数',
          en: 'Arrow sides'
        },
        value: 8,
        min: 3,
        max: 64
      },
      gap: {
        title: {
          zh: '箭头与节点的距离',
          en: 'Distance between arrow and node'
        },
        value: 2.2,
        min: 0,
        max: 40
      },
      earliest: {
        title: {
          zh: '箭头最早出现在连线的什么位置',
          en: 'Earliest place of the arrow along its line'
        },
        value: 0.5,
        min: 0,
        max: 1
      }
    }
  }
})
