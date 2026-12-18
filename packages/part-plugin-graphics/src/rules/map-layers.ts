import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图层次',
    en: 'Relation map layers'
  },
  description: {
    zh: '每类节点放在第几层，各层多大、多扁，节点多大',
    en: 'Which layer each kind of node sits on, how large and flat the layers are, and how large a node is'
  },
  rules: {
    kinds: {
      title: {
        zh: '各层的节点类型，从中心向外；没列出的放最外层',
        en: 'Node kinds of each layer, from the centre outward; other kinds go to the outermost'
      },
      value: [
        ['project'],
        ['page', 'node', 'part', 'fragment', 'slot', 'layout'],
        ['store', 'derive', 'model', 'context'],
        [
          'resource',
          'effect',
          'hook',
          'helper',
          'event',
          'errors',
          'messages',
          'theme',
          'style',
          'rules',
          'build',
          'env'
        ]
      ]
    },
    radii: {
      title: {
        zh: '各层最小半径',
        en: 'Smallest radius of each layer'
      },
      value: [0, 40, 52, 64]
    },
    gap: {
      title: {
        zh: '相邻两层的间距',
        en: 'Gap between neighbouring layers'
      },
      value: 12,
      min: 0,
      max: 200
    },
    flatness: {
      title: {
        zh: '高度与宽度之比，越小越扁',
        en: 'Height relative to width; smaller is flatter'
      },
      value: 0.5,
      min: 0.05,
      max: 1
    },
    room: {
      title: {
        zh: '每个节点占用的面积，节点多时撑大半径',
        en: 'Area kept for each node; many nodes make a layer larger'
      },
      value: 22,
      min: 1,
      max: 400
    },
    crowdedCentre: {
      title: {
        zh: '中心有多个节点时的最小半径',
        en: 'Smallest centre radius when several nodes share it'
      },
      value: 14,
      min: 0,
      max: 200
    },
    twist: {
      title: {
        zh: '每向外一层多转的角度',
        en: 'Extra turn of each layer outward'
      },
      value: 0.7,
      min: 0,
      max: 6.3,
      unit: 'rad'
    },
    sector: {
      title: {
        zh: '同类节点聚拢的程度',
        en: 'How strongly nodes of one kind gather'
      },
      value: 0.25,
      min: 0,
      max: 1
    },
    node: {
      sizes: {
        title: {
          zh: '节点基本大小：总数达到 from 时用对应的 radius，从多到少列出',
          en: 'Base node size: the first entry whose `from` the node count reaches'
        },
        value: [
          {
            from: 500,
            radius: 1.4
          },
          {
            from: 120,
            radius: 2
          },
          {
            from: 0,
            radius: 2.7
          }
        ]
      },
      growth: {
        title: {
          zh: '关系越多节点越大的速度',
          en: 'How fast a node grows with its relations'
        },
        value: 0.55,
        min: 0,
        max: 5
      },
      maxGrowth: {
        title: {
          zh: '节点最多变大多少',
          en: 'Most a node grows'
        },
        value: 2.4,
        min: 0,
        max: 20
      },
      highlighted: {
        title: {
          zh: '选中或相邻节点的放大倍数',
          en: 'Scale of selected and neighbouring nodes'
        },
        value: 1.35,
        min: 1,
        max: 4
      }
    }
  }
})
