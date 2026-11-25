import { defineDerive } from '@migaia/part-host'
import type { ICategoryNode } from '../stores/categories-view.ts'

/** Input slice read by `category-tree`. */
type ICategoryTreeInputs = {
  readonly 'categories-view': { readonly nodes: readonly ICategoryNode[] }
}

/** One category with its child categories, as rendered by the recursive `shadcn:tree` fragment. */
export type ICategoryTreeItem = {
  readonly id: string
  readonly name: string
  readonly productCount: number
  /** True when `children` is non-empty; set while linking children. */
  hasChildren: boolean
  readonly children: ICategoryTreeItem[]
}

/** Builds the nested category tree from the flat `parentId` list in O(n), keeping sibling order. */
export function buildCategoryTree(inputs: ICategoryTreeInputs): readonly ICategoryTreeItem[] {
  /** Tree items indexed by category id. */
  const byId = new Map<string, ICategoryTreeItem>()
  for (const node of inputs['categories-view'].nodes) {
    byId.set(node.id, {
      id: node.id,
      name: node.name,
      productCount: node.productIds.length,
      hasChildren: false,
      children: []
    })
  }
  /** Top-level categories in list order. */
  const roots: ICategoryTreeItem[] = []
  for (const node of inputs['categories-view'].nodes) {
    const item = byId.get(node.id) as ICategoryTreeItem
    const parent = node.parentId === null ? undefined : byId.get(node.parentId)
    if (parent === undefined) roots.push(item)
    else {
      parent.children.push(item)
      parent.hasChildren = true
    }
  }
  return roots
}

/** Nested category tree for the Categories page. */
export default defineDerive({
  reads: ['categories-view.nodes'],
  compute: 'buildCategoryTree'
})
