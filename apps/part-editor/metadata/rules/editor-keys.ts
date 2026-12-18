import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: { zh: '编辑器快捷键', en: 'Editor shortcuts' },
  description: {
    zh: '哪个键做什么。写法如 mod+shift+z，mod 在苹果电脑上是 Command，其他电脑是 Control；同一动作可以有多个键，提示里显示第一个',
    en: 'Which key does what. A key is written mod+shift+z; mod is Command on a Mac and Control elsewhere. An action may have several keys, and hints show the first'
  },
  rules: {
    history: {
      undo: { title: { zh: '撤销', en: 'Undo' }, value: ['mod+z'] },
      redo: { title: { zh: '重做', en: 'Redo' }, value: ['mod+shift+z'] }
    },
    selection: {
      clear: { title: { zh: '取消选中', en: 'Clear the selection' }, value: ['escape'] }
    },
    node: {
      'move-up': { title: { zh: '上移节点', en: 'Move the node up' }, value: ['alt+arrowup'] },
      'move-down': {
        title: { zh: '下移节点', en: 'Move the node down' },
        value: ['alt+arrowdown']
      },
      duplicate: { title: { zh: '复制节点', en: 'Duplicate the node' }, value: ['mod+d'] },
      'wrap-fragment': { title: { zh: '包成片段', en: 'Wrap as a fragment' }, value: ['mod+g'] },
      delete: { title: { zh: '删除节点', en: 'Delete the node' }, value: ['backspace', 'delete'] }
    },
    mode: {
      select: { title: { zh: '选择模式', en: 'Select mode' }, value: ['v'] },
      drag: { title: { zh: '拖动模式', en: 'Drag mode' }, value: ['h'] }
    },
    browser: {
      reload: {
        title: {
          zh: '重新加载（浏览器自带，只用于提示）',
          en: 'Reload (built into the browser; shown as a hint)'
        },
        value: ['mod+r']
      }
    },
    ownKeysInside: {
      title: {
        zh: '这些弹层自己处理按键，里面按节点和模式的快捷键不生效',
        en: 'Popups that read keys themselves; node and mode shortcuts do nothing inside them'
      },
      value: '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="combobox"]'
    }
  }
})
