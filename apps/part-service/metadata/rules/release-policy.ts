import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '策略怎样拦截发布',
    en: 'How policies hold back a release'
  },
  description: {
    zh: '策略物料里能写哪些发布检查、检查和审批管哪些环境。`checks` 下值为 `false` 的检查不再提供',
    en: 'Which release checks a policy may require, and which environments the checks and the approval guard. A check under `checks` whose value is `false` is no longer offered'
  },
  rules: {
    guardedEnvironments: {
      title: {
        zh: '检查和审批管的环境',
        en: 'Environments the checks and the approval guard'
      },
      description: {
        zh: '发布到这些环境之前，策略要求的检查都要通过，需要审批的要先批准；其它环境用来试，不拦',
        en: 'Before a release to these, every required check holds and a required approval is given; the other environments are for trying things and are not held back'
      },
      value: ['prod'],
      options: ['dev', 'staging', 'prod']
    },
    approveOwnRequest: {
      title: {
        zh: '可以批准自己提的申请',
        en: 'A person may approve their own request'
      },
      description: {
        zh: '关着时，审批必须由另一位管理员来做',
        en: 'While off, another administrator has to decide'
      },
      value: false
    },
    checks: {
      noWarnings: {
        title: {
          zh: '构建时没有警告',
          en: 'No warnings while building'
        },
        description: {
          zh: '构建会检查项目的每个页面和单元；有错误时构建直接失败，这一项要求连警告也没有',
          en: 'A build checks every page and unit of the project; errors fail it, and this asks for no warnings either'
        },
        value: true
      },
      stagedFirst: {
        title: {
          zh: '先发布到预发环境',
          en: 'Released to staging first'
        },
        description: {
          zh: '同一个构建要先在预发环境上线过，才能发布到生产环境',
          en: 'The same build has to have been on staging before it reaches production'
        },
        value: true
      },
      latestRevision: {
        title: {
          zh: '构建的是最新内容',
          en: 'Built from the latest content'
        },
        description: {
          zh: '构建之后项目又改过的话，要重新构建再发布',
          en: 'When the project changed after the build, it has to be built again'
        },
        value: true
      }
    }
  }
})
