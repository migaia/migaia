import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '组织的删除',
    en: 'Deleting an organization'
  },
  description: {
    zh: '删除组织立即生效，不能恢复；步骤按顺序在一个事务里执行，任何一步失败就全部撤回',
    en: 'Deleting an organization takes effect at once and cannot be undone; the steps run in order in one transaction, and if one fails, all are undone'
  },
  rules: {
    delete: {
      refuse: {
        title: {
          zh: '什么情况拒绝删除',
          en: 'When a delete is refused'
        },
        value: ['personal', 'name-not-typed', 'projects-left'],
        options: ['personal', 'name-not-typed', 'projects-left']
      },
      steps: {
        title: {
          zh: '删除时做什么',
          en: 'What a delete does'
        },
        value: [
          'projects',
          'members',
          'agents',
          'invitations',
          'files',
          'workspace-purges',
          'remaining-keys',
          'record',
          'demo'
        ],
        options: [
          'projects',
          'members',
          'agents',
          'invitations',
          'files',
          'workspace-purges',
          'remaining-keys',
          'record',
          'demo'
        ]
      }
    }
  }
})
