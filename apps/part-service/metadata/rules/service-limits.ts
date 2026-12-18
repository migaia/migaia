import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '服务的次数、时长与大小限制',
    en: 'Rates, times and sizes of the service'
  },
  description: {
    zh: '写入次数、命令和构建的时长、文件大小，以及各种记录保留多少',
    en: 'How often a caller may write, how long commands and builds may run, how large files are and how much is kept'
  },
  rules: {
    rate: {
      writes: {
        title: {
          zh: '每个凭证每分钟最多写入几次',
          en: 'Writes per credential and minute'
        },
        value: 60,
        min: 1,
        max: 100000
      },
      treePushes: {
        title: {
          zh: '每个凭证每分钟最多保存几次源文件',
          en: 'Source tree pushes per credential and minute'
        },
        value: 300,
        min: 1,
        max: 100000
      },
      tracked: {
        title: {
          zh: '最多记住多少个凭证',
          en: 'Most credentials remembered at once'
        },
        value: 100000,
        min: 100,
        max: 10000000
      }
    },
    command: {
      longest: {
        title: {
          zh: '命令最长运行多久',
          en: 'Longest run of a command'
        },
        value: 30,
        min: 1,
        max: 600,
        unit: 's'
      },
      repeatKept: {
        title: {
          zh: '重复请求多久内返回同一结果',
          en: 'Time a repeated request gets the same answer'
        },
        value: 24,
        min: 1,
        max: 168,
        unit: 'hour'
      }
    },
    build: {
      longest: {
        title: {
          zh: '构建最长运行多久',
          en: 'Longest run of a build'
        },
        value: 10,
        min: 1,
        max: 60,
        unit: 'min'
      },
      checkLongest: {
        title: {
          zh: '检查与生成最长运行多久',
          en: 'Longest run of a check or generation'
        },
        value: 60,
        min: 5,
        max: 600,
        unit: 's'
      }
    },
    avatar: {
      size: {
        title: {
          zh: '头像文件最大多少',
          en: 'Largest avatar file'
        },
        value: 1024,
        min: 16,
        max: 10240,
        unit: 'KB'
      }
    },
    link: {
      codeLasts: {
        title: {
          zh: '关联本地文件夹的代码多久失效',
          en: 'Code that links a local folder expires after'
        },
        value: 5,
        min: 1,
        max: 60,
        unit: 'min'
      }
    },
    devSession: {
      lasts: {
        title: {
          zh: '本地开发多久没有回应算断开',
          en: 'Silence after which local development counts as gone'
        },
        value: 90,
        min: 5,
        max: 600,
        unit: 's'
      }
    },
    history: {
      savesKept: {
        title: {
          zh: '新项目保留几个保存点',
          en: 'Saves kept in a new project'
        },
        value: 50,
        min: 1,
        max: 10000
      },
      changesShown: {
        title: {
          zh: '最近改动列出几条',
          en: 'Recent changes listed'
        },
        value: 20,
        min: 1,
        max: 200
      }
    },
    agentFeed: {
      shown: {
        title: {
          zh: '协作动态最多留几条',
          en: 'Agent calls kept in the live feed'
        },
        value: 50,
        min: 10,
        max: 1000
      }
    },
    map: {
      cached: {
        title: {
          zh: '内存里最多留几张项目地图',
          en: 'Project maps kept in memory'
        },
        value: 64,
        min: 1,
        max: 10000
      }
    }
  }
})
