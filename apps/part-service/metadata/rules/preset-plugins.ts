import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '预设可选的插件',
    en: 'Plugins a preset may enable'
  },
  description: {
    zh: '预设表单列出的插件，新建项目时写进项目配置并装好依赖。`choices` 下每组是一类用途，值为 `false` 的插件不再提供；基础插件每个项目都有，不列在这里',
    en: 'Plugins the preset form lists; a new project gets them in its config with their packages. Each group under `choices` is one purpose; a plugin whose value is `false` is no longer offered. Base plugins are in every project and are not listed'
  },
  rules: {
    oneOf: {
      title: {
        zh: '只能选一个的组',
        en: 'Groups that take one plugin'
      },
      description: {
        zh: '组里的插件做同一件事，一个项目装两个会互相重复',
        en: 'Plugins of these groups do the same job, so a project takes one'
      },
      value: ['state', 'data', 'form', 'chart'],
      options: ['state', 'data', 'form', 'chart', 'visual', 'behavior']
    },
    choices: {
      state: {
        'store-zustand': {
          title: { zh: 'Zustand 状态', en: 'Zustand state' },
          description: {
            zh: '页面共用的数据放进一个仓库，适合字段较多、多处一起改的状态',
            en: 'Keeps shared page data in one store; fits state with many fields changed together'
          },
          value: true
        },
        'store-jotai': {
          title: { zh: 'Jotai 状态', en: 'Jotai state' },
          description: {
            zh: '把状态拆成一个个小单元，只刷新用到的部分，适合零散的状态',
            en: 'Splits state into small units and redraws only what uses them; fits scattered state'
          },
          value: true
        }
      },
      data: {
        'query-tanstack': {
          title: { zh: 'TanStack 请求', en: 'TanStack Query' },
          description: {
            zh: '请求接口并缓存结果，自动去重、重试和后台刷新',
            en: 'Loads and caches API data, with deduplication, retries and background refresh'
          },
          value: true
        },
        'query-ahooks': {
          title: { zh: 'ahooks 请求', en: 'ahooks request' },
          description: {
            zh: '用 ahooks 的规则请求接口，支持轮询、防抖和节流，适合已经在用它的团队',
            en: 'Loads API data by the ahooks rules, with polling, debounce and throttle; fits teams already using it'
          },
          value: true
        }
      },
      form: {
        'form-rhf': {
          title: { zh: '完整表单', en: 'React Hook Form' },
          description: {
            zh: '字段多、有联动或动态增减行的表单，带逐项校验',
            en: 'Forms with many fields, linked fields or added rows, validated field by field'
          },
          value: true
        },
        'form-mini': {
          title: { zh: '轻量表单', en: 'Light forms' },
          description: {
            zh: '只有几个字段的简单表单，体积更小，同样带校验',
            en: 'Simple forms with a few fields; smaller, also validated'
          },
          value: true
        }
      },
      chart: {
        'chart-echarts': {
          title: { zh: 'ECharts 图表', en: 'ECharts' },
          description: {
            zh: '图表类型最全，数据量大时也流畅，适合数据看板',
            en: 'The widest range of charts, smooth with large data; fits dashboards'
          },
          value: true
        },
        'chart-recharts': {
          title: { zh: 'Recharts 图表', en: 'Recharts' },
          description: {
            zh: '折线、柱状、饼图等常用图表，写法简单、体积小',
            en: 'Common line, bar and pie charts; simple and small'
          },
          value: true
        },
        'chart-vega': {
          title: { zh: 'Vega 图表', en: 'Vega' },
          description: {
            zh: '用一份描述生成图表，适合探索数据和少见的图形',
            en: 'Draws charts from a description; fits data exploration and unusual charts'
          },
          value: true
        }
      },
      visual: {
        'chart-lightweight': {
          title: { zh: '行情走势图', en: 'Price charts' },
          description: {
            zh: '股票、币价等随时间变化的行情图，可以与上面的图表一起用',
            en: 'Price charts over time, such as stocks; may be used beside a chart plugin'
          },
          value: true
        },
        graphics: {
          title: { zh: '三维画面', en: '3D graphics' },
          description: {
            zh: '在页面里展示三维模型和场景，会增加较大的体积',
            en: 'Shows 3D models and scenes in a page; adds a lot of size'
          },
          value: true
        },
        motion: {
          title: { zh: '动效', en: 'Motion' },
          description: {
            zh: '进场、滚动和时间线动画',
            en: 'Entrance, scroll and timeline animation'
          },
          value: true
        }
      },
      behavior: {
        'hooks-react': {
          title: { zh: '基础交互', en: 'Basic behavior' },
          description: {
            zh: '开关、倒计时、防抖、本地保存等常用页面行为',
            en: 'Common page behavior: toggles, countdowns, debounce and local saving'
          },
          value: true
        },
        'hooks-ahooks': {
          title: { zh: '扩展交互', en: 'More behavior' },
          description: {
            zh: '尺寸、悬停、滚动、快捷键等七十多种现成的页面行为',
            en: 'Over seventy ready page behaviors, such as size, hover, scroll and shortcuts'
          },
          value: true
        },
        devtools: {
          title: { zh: '开发检查面板', en: 'Inspection panel' },
          description: {
            zh: '开发时查看每个组件的配置、状态和事件，正式发布不包含',
            en: 'Shows the config, state and events of each component while developing; left out of releases'
          },
          value: true
        }
      }
    }
  }
})
