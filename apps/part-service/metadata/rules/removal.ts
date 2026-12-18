import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: {
    zh: '删除后的保留期',
    en: 'Keeping what was deleted'
  },
  description: {
    zh: '删除的工作空间和项目先保留一段时间，可以恢复；到期后由定时清除彻底删掉',
    en: 'A deleted workspace or project is kept for a while and can be restored; the scheduled purge then removes it for good'
  },
  rules: {
    keepDays: {
      title: {
        zh: '保留几天',
        en: 'Days it can be restored'
      },
      value: 30,
      min: 1,
      max: 365,
      unit: 'day'
    },
    checkEvery: {
      title: {
        zh: '多久查一次到期的',
        en: 'Time between two purge runs'
      },
      value: 60,
      min: 1,
      max: 1440,
      unit: 'min'
    }
  }
})
