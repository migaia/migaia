import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '关系图浮层',
    en: 'Relation map panels'
  },
  description: {
    zh: '左下角小地图和悬停提示的大小、位置与外观',
    en: 'Size, place and look of the overview map and the hover hint'
  },
  rules: {
    overview: {
      width: {
        title: {
          zh: '小地图宽度',
          en: 'Overview width'
        },
        value: 112,
        min: 40,
        max: 600,
        unit: 'px'
      },
      height: {
        title: {
          zh: '小地图高度',
          en: 'Overview height'
        },
        value: 76,
        min: 30,
        max: 600,
        unit: 'px'
      },
      fill: {
        title: {
          zh: '节点占小地图的比例',
          en: 'Share of the overview the nodes fill'
        },
        value: 0.42,
        min: 0.1,
        max: 0.5
      },
      smallestExtent: {
        title: {
          zh: '小地图至少显示多大范围',
          en: 'Smallest range the overview shows'
        },
        value: 60,
        min: 1,
        max: 1000
      },
      dot: {
        title: {
          zh: '节点大小',
          en: 'Dot size'
        },
        value: 1.4,
        min: 0.5,
        max: 10,
        unit: 'px'
      },
      selectedDot: {
        title: {
          zh: '选中节点大小',
          en: 'Dot size of the selected node'
        },
        value: 2.6,
        min: 0.5,
        max: 20,
        unit: 'px'
      },
      dotOpacity: {
        title: {
          zh: '节点不透明度',
          en: 'Dot opacity'
        },
        value: 0.72,
        min: 0,
        max: 1
      },
      view: {
        title: {
          zh: '当前视野框的宽和高',
          en: 'Width and height of the current view frame'
        },
        value: [12, 8]
      },
      viewOpacity: {
        title: {
          zh: '视野框不透明度',
          en: 'Opacity of the view frame'
        },
        value: 0.85,
        min: 0,
        max: 1
      },
      style: {
        title: {
          zh: '外观',
          en: 'Look'
        },
        value: {
          position: 'absolute',
          left: '10px',
          bottom: '10px',
          borderRadius: '6px',
          background: 'color-mix(in oklch, var(--bg) 82%, transparent)',
          border: '1px solid var(--line)',
          pointerEvents: 'none'
        }
      }
    },
    hint: {
      offset: {
        title: {
          zh: '离节点的横向和纵向距离',
          en: 'Horizontal and vertical distance from the node'
        },
        value: [10, -12]
      },
      inset: {
        title: {
          zh: '离左侧和上方边缘的最小距离',
          en: 'Smallest distance from the left and top edge'
        },
        value: 8,
        min: 0,
        max: 60,
        unit: 'px'
      },
      room: {
        title: {
          zh: '右侧和下方至少留多少',
          en: 'Room kept at the right and bottom'
        },
        value: [140, 28]
      },
      style: {
        title: {
          zh: '外观',
          en: 'Look'
        },
        value: {
          position: 'absolute',
          pointerEvents: 'none',
          padding: '2px 8px',
          borderRadius: '6px',
          background: 'var(--bg)',
          border: '1px solid var(--line)',
          color: 'var(--text)',
          fontSize: '12px',
          whiteSpace: 'nowrap'
        }
      }
    }
  }
})
