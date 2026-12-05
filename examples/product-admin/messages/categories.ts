import { defineMessages } from '@migaia/part-host'

/** Localized copy of the categories page (`en` and `zh`). */
export const categoriesMessages = {
  en: {
    transferAvailableEmpty: 'Every product is linked.',
    transferLinkedEmpty: 'No linked products yet.',
    transferLink: 'Link',
    transferRemove: 'Remove',
    headerTitle: 'Categories, Attributes & Variations',
    headerDescription:
      'Manage the category tree (add, rename, move), validate the category form, and choose the products in each category.',
    treeCardTitle: 'Category tree',
    catDraftInputPlaceholder: 'Category name…',
    catAddChildLabel: 'Add child',
    catRenameLabel: 'Rename selected',
    catNodeSelected: 'Selected',
    catNodeUpTitle: 'Move up',
    catNodeDownTitle: 'Move down',
    categoryFormTitle: 'Category details',
    cfLblId: 'Category ID',
    cfLblName: 'Category name',
    cfLblAttributesText: 'Attributes (comma-separated)',
    cfCtlAttributesTextPlaceholder: 'Driver Size, ANC Rating',
    cfLblVariationsText: 'Variation axes (comma-separated)',
    cfCtlVariationsTextPlaceholder: 'Color, Edition',
    cfSaveLabel: 'Save category',
    attrsVarsCardTitle: 'Active Attributes & Variation Axes',
    transferCardTitle: 'Linked products',
    transferCardDescription: 'Add products to the selected category or remove them from it.'
  },
  zh: {
    transferAvailableEmpty: '所有商品都已关联。',
    transferLinkedEmpty: '还没有关联商品。',
    transferLink: '关联',
    transferRemove: '移除',
    headerTitle: '类目、属性与规格',
    headerDescription: '管理类目层级（添加、重命名、移动），校验类目表单，并维护类目下的商品。',
    treeCardTitle: '类目树',
    catDraftInputPlaceholder: '类目名称…',
    catAddChildLabel: '添加子类目',
    catRenameLabel: '重命名所选',
    catNodeSelected: '已选',
    catNodeUpTitle: '上移',
    catNodeDownTitle: '下移',
    categoryFormTitle: '类目详情',
    cfLblId: '类目编号',
    cfLblName: '类目名称',
    cfLblAttributesText: '属性（逗号分隔）',
    cfCtlAttributesTextPlaceholder: '单元尺寸，降噪等级',
    cfLblVariationsText: '规格维度（逗号分隔）',
    cfCtlVariationsTextPlaceholder: '颜色，版本',
    cfSaveLabel: '保存类目',
    attrsVarsCardTitle: '当前属性与规格维度',
    transferCardTitle: '关联商品',
    transferCardDescription: '把商品加入所选类目，或从中移出。'
  }
} as const

/** Message catalog unit registering the `categories` i18n namespace. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'categoriesMessages'
})
