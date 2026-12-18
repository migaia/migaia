import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '项目的删除、恢复与清除',
    en: 'Deleting, restoring and purging a project'
  },
  description: {
    zh: '每组步骤按顺序在一个事务里执行，任何一步失败就全部撤回。清除时先删按清单查找的内容，最后删剩余数据',
    en: 'The steps of a group run in order in one transaction; if one fails, all are undone. A purge first removes what is found through an index, then the remaining keys'
  },
  rules: {
    delete: {
      refuse: {
        title: {
          zh: '什么情况拒绝删除',
          en: 'When a delete is refused'
        },
        value: ['name-not-typed'],
        options: ['name-not-typed']
      },
      steps: {
        title: {
          zh: '删除时做什么',
          en: 'What a delete does'
        },
        value: ['mark-deleted', 'schedule-purge', 'end-editor-sessions'],
        options: ['mark-deleted', 'schedule-purge', 'end-editor-sessions']
      }
    },
    restore: {
      steps: {
        title: {
          zh: '恢复时做什么',
          en: 'What a restore does'
        },
        value: ['clear-mark', 'cancel-purge'],
        options: ['clear-mark', 'cancel-purge']
      }
    },
    purge: {
      steps: {
        title: {
          zh: '到期清除时删什么',
          en: 'What a purge removes'
        },
        value: [
          'access',
          'files',
          'assets',
          'library-entry',
          'remaining-keys',
          'conflict-entry',
          'list-entry',
          'purge-entry'
        ],
        options: [
          'access',
          'files',
          'assets',
          'library-entry',
          'remaining-keys',
          'conflict-entry',
          'list-entry',
          'purge-entry'
        ]
      }
    }
  }
})
