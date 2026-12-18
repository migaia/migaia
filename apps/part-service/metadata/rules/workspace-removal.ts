import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '工作空间的删除、恢复与清除',
    en: 'Deleting, restoring and purging a workspace'
  },
  description: {
    zh: '每组步骤按顺序在一个事务里执行，任何一步失败就全部撤回。清除时先删按清单查找的内容，最后删剩余数据和保留的记录',
    en: 'The steps of a group run in order in one transaction; if one fails, all are undone. A purge first removes what is found through an index, then the remaining keys and the kept record'
  },
  rules: {
    delete: {
      refuse: {
        title: {
          zh: '什么情况拒绝删除',
          en: 'When a delete is refused'
        },
        value: ['name-not-typed', 'projects-left'],
        options: ['name-not-typed', 'projects-left']
      },
      steps: {
        title: {
          zh: '删除时做什么',
          en: 'What a delete does'
        },
        value: ['keep-record', 'hide', 'schedule-purge', 'leave-demo'],
        options: ['keep-record', 'hide', 'schedule-purge', 'leave-demo']
      }
    },
    restore: {
      steps: {
        title: {
          zh: '恢复时做什么',
          en: 'What a restore does'
        },
        value: ['show', 'drop-kept-record', 'cancel-purge', 'join-demo'],
        options: ['show', 'drop-kept-record', 'cancel-purge', 'join-demo']
      }
    },
    purge: {
      steps: {
        title: {
          zh: '到期清除时删什么',
          en: 'What a purge removes'
        },
        value: [
          'projects',
          'access',
          'agent-tokens',
          'personal-tokens',
          'invited-access',
          'materials',
          'presets',
          'files',
          'remaining-keys',
          'kept-record'
        ],
        options: [
          'projects',
          'access',
          'agent-tokens',
          'personal-tokens',
          'invited-access',
          'materials',
          'presets',
          'files',
          'remaining-keys',
          'kept-record'
        ]
      }
    }
  }
})
