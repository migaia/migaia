# @migaia/part-plugin-studio 使用指南

天枢项目的可视化编辑器与工作台插件：提供页面树结构编辑、撤销/重做历史、JSON5 元数据视图、节点分层检查器、事件链编辑器、物料库面板、画布高亮浮层，以及可复用的工作台与控制台组件（`command-bar`、`library-browser`、`member-list`、`audit-table`、`release-pipeline`）。

## 导出入口

- `@migaia/part-plugin-studio`：代码生成插件入口，用于 `defineProject({ plugins: [studioPlugin()] })`。
- `@migaia/part-plugin-studio/runtime`：运行时编辑会话、历史栈、高亮控制器与可复用工作台组件。
