import { defineStore } from '@migaia/part-host'

/** One flat/hierarchical category entry managed by the Categories & Variations editor. */
export type ICategoryNode = {
  readonly id: string
  readonly name: string
  readonly parentId: string | null
  readonly attributes: readonly string[]
  readonly variations: readonly string[]
  readonly productIds: readonly string[]
}

/** Compact product option available for category transfer-list linking. */
export type ICategoryProductOption = {
  readonly id: string
  readonly name: string
}

/** State owned by the Categories & Variations workspace. */
export type ICategoriesViewState = {
  readonly nodes: readonly ICategoryNode[]
  readonly selectedId: string
  readonly selectedName: string
  readonly attributes: readonly string[]
  readonly variations: readonly string[]
  readonly linkedProductIds: readonly string[]
  readonly availableProducts: readonly ICategoryProductOption[]
  readonly saveNote: string
  /** Text typed in the tree toolbar, used as the name for “Add child” and “Rename”. */
  readonly draftName: string
}

/** Initial hierarchical e-commerce categories and transfer-list product pool. */
export const initialCategoriesView: ICategoriesViewState = {
  nodes: [
    {
      id: 'cat-electronics',
      name: 'Electronics',
      parentId: null,
      attributes: ['Warranty', 'Voltage'],
      variations: ['Color', 'Edition'],
      productIds: []
    },
    {
      id: 'cat-audio',
      name: 'Audio',
      parentId: 'cat-electronics',
      attributes: ['Driver Size', 'ANC Rating', 'Battery Hours'],
      variations: ['Color', 'Edition', 'Bundle'],
      productIds: ['prod-1001', 'prod-1002']
    },
    {
      id: 'cat-laptops',
      name: 'Laptops',
      parentId: 'cat-electronics',
      attributes: ['CPU', 'Memory', 'Display'],
      variations: ['Color', 'Storage', 'Keyboard'],
      productIds: ['prod-1003', 'prod-1004']
    },
    {
      id: 'cat-apparel',
      name: 'Apparel',
      parentId: null,
      attributes: ['Fabric', 'Care'],
      variations: ['Color', 'Size'],
      productIds: ['prod-1006']
    },
    {
      id: 'cat-home',
      name: 'Home & Living',
      parentId: null,
      attributes: ['Material', 'Finish'],
      variations: ['Finish', 'Dimensions'],
      productIds: ['prod-1008']
    },
    {
      id: 'cat-accessories',
      name: 'Accessories',
      parentId: null,
      attributes: ['Material', 'Weight g'],
      variations: ['Color', 'Capacity'],
      productIds: ['prod-1010']
    }
  ],
  selectedId: 'cat-audio',
  selectedName: 'Audio',
  attributes: ['Driver Size', 'ANC Rating', 'Battery Hours'],
  variations: ['Color', 'Edition', 'Bundle'],
  linkedProductIds: ['prod-1001', 'prod-1002'],
  availableProducts: [
    { id: 'prod-1001', name: 'Aurora Studio ANC Headphones' },
    { id: 'prod-1002', name: 'Kestrel Planar Open-Back Monitors' },
    { id: 'prod-1003', name: 'Nordic Ultrabook 14 Pro' },
    { id: 'prod-1004', name: 'Veloce Creator Workstation 16' },
    { id: 'prod-1006', name: 'Solstice Alpine Shell Jacket' },
    { id: 'prod-1008', name: 'Cinder Architectural Desk Lamp' },
    { id: 'prod-1010', name: 'Vanguard Ballistic Commuter Pack 24L' }
  ],
  saveNote: 'ready',
  draftName: ''
}

/**
 * Built-in store backing category hierarchy, attributes/variations, and product transfer-list
 * links.
 */
export default defineStore({
  initial: 'initialCategoriesView',
  scope: 'app'
})
