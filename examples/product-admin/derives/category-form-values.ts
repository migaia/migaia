import { defineDerive } from '@migaia/part-host'

/** Input slice read by `category-form-values`. */
type ICategoryFormInputs = {
  readonly 'categories-view': {
    readonly selectedId: string
    readonly selectedName: string
    readonly attributes: readonly string[]
    readonly variations: readonly string[]
  }
}

/** Values the category form edits: the selected category with its lists as comma-separated text. */
export function computeCategoryFormValues(
  inputs: ICategoryFormInputs
): Readonly<Record<string, unknown>> {
  const view = inputs['categories-view']
  return {
    id: view.selectedId,
    name: view.selectedName,
    attributesText: view.attributes.join(', '),
    variationsText: view.variations.join(', ')
  }
}

/** Form values for the selected category; a new record each time the selection or its lists change. */
export default defineDerive({
  reads: [
    'categories-view.selectedId',
    'categories-view.selectedName',
    'categories-view.attributes',
    'categories-view.variations'
  ],
  compute: 'computeCategoryFormValues'
})
