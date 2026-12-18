import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '登录与邀请的时限',
    en: 'Sign-in and invitation times'
  },
  description: {
    zh: '登录保持多久、失败几次锁定、各种链接多久失效',
    en: 'How long a sign-in lasts, when failures lock an account and when links expire'
  },
  rules: {
    console: {
      lasts: {
        title: {
          zh: '控制台登录保持多久',
          en: 'Console sign-in lasts'
        },
        value: 168,
        min: 1,
        max: 8760,
        unit: 'hour'
      },
      renewAfter: {
        title: {
          zh: '用满多久后续期',
          en: 'Use after which it is renewed'
        },
        value: 60,
        min: 1,
        max: 1440,
        unit: 'min'
      }
    },
    editor: {
      lasts: {
        title: {
          zh: '编辑器登录保持多久',
          en: 'Editor sign-in lasts'
        },
        value: 8,
        min: 1,
        max: 168,
        unit: 'hour'
      },
      renewAfter: {
        title: {
          zh: '用满多久后续期',
          en: 'Use after which it is renewed'
        },
        value: 5,
        min: 1,
        max: 1440,
        unit: 'min'
      },
      ticket: {
        title: {
          zh: '从控制台进编辑器的凭证多久失效',
          en: 'Ticket from the console into the editor expires after'
        },
        value: 60,
        min: 5,
        max: 600,
        unit: 's'
      }
    },
    lock: {
      after: {
        title: {
          zh: '连续失败几次锁定',
          en: 'Failed sign-ins that lock an account'
        },
        value: 5,
        min: 1,
        max: 100
      },
      time: {
        title: {
          zh: '锁定多久，也是计数的时间段',
          en: 'Lock time, also the time failures are counted in'
        },
        value: 15,
        min: 1,
        max: 1440,
        unit: 'min'
      }
    },
    signUp: {
      perEmail: {
        title: {
          zh: '同一邮箱最多注册几次',
          en: 'Sign-ups per email address'
        },
        value: 5,
        min: 1,
        max: 1000
      },
      emailTime: {
        title: {
          zh: '按邮箱计数的时间段',
          en: 'Time sign-ups per email are counted in'
        },
        value: 15,
        min: 1,
        max: 1440,
        unit: 'min'
      },
      perSource: {
        title: {
          zh: '同一来源最多注册几次',
          en: 'Sign-ups per source address'
        },
        value: 20,
        min: 1,
        max: 10000
      },
      sourceTime: {
        title: {
          zh: '按来源计数的时间段',
          en: 'Time sign-ups per source are counted in'
        },
        value: 60,
        min: 1,
        max: 1440,
        unit: 'min'
      },
      tracked: {
        title: {
          zh: '最多记住多少个邮箱或来源',
          en: 'Most addresses remembered at once'
        },
        value: 10000,
        min: 100,
        max: 1000000
      }
    },
    invitation: {
      lasts: {
        title: {
          zh: '邀请链接多久失效',
          en: 'Invitation link expires after'
        },
        value: 7,
        min: 1,
        max: 30,
        unit: 'day'
      },
      longest: {
        title: {
          zh: '启动参数最长能设多久',
          en: 'Longest time a start option may set'
        },
        value: 30,
        min: 1,
        max: 365,
        unit: 'day'
      },
      keptAfter: {
        title: {
          zh: '失效后状态还保留多久',
          en: 'Time its status is kept after that'
        },
        value: 30,
        min: 1,
        max: 365,
        unit: 'day'
      }
    },
    reset: {
      lasts: {
        title: {
          zh: '重置密码链接多久失效',
          en: 'Password reset link expires after'
        },
        value: 30,
        min: 1,
        max: 1440,
        unit: 'min'
      },
      longest: {
        title: {
          zh: '启动参数最长能设多久',
          en: 'Longest time a start option may set'
        },
        value: 24,
        min: 1,
        max: 168,
        unit: 'hour'
      },
      repeatAfter: {
        title: {
          zh: '多久才能再发一封',
          en: 'Time before another mail may be sent'
        },
        value: 60,
        min: 1,
        max: 3600,
        unit: 's'
      }
    },
    personalToken: {
      usedEvery: {
        title: {
          zh: '最近使用时间多久更新一次',
          en: 'Time between updates of the last use'
        },
        value: 60,
        min: 1,
        max: 1440,
        unit: 'min'
      }
    },
    cleanUp: {
      every: {
        title: {
          zh: '多久清理一次过期记录',
          en: 'Time between two clean-ups of expired records'
        },
        value: 60,
        min: 1,
        max: 1440,
        unit: 'min'
      }
    },
    device: {
      nameLength: {
        title: {
          zh: '设备名称最多保留几个字',
          en: 'Characters kept of a device name'
        },
        value: 200,
        min: 20,
        max: 1000
      }
    }
  }
})
