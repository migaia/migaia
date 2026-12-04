/** Advanced section model generators: the project's models and the model the buttons act on. */
import { defineDerive } from '@migaia/part-host'
import type { IState } from '../types.ts'

/** Model generators view model. */
export function computeModelGeneratorView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly generatorModel: string }
}) {
  /** Model unit ids, in project order. */
  const modelIds = (stores.project.state?.units ?? [])
    .filter((unit) => unit.kind === 'model')
    .map((unit) => unit.id)
  return {
    hasModels: modelIds.length > 0,
    generatorModel: stores.ui.generatorModel || (modelIds[0] ?? ''),
    modelOptions: modelIds.map((id) => ({ id, label: id }))
  }
}

export default defineDerive({
  reads: ['project.state', 'ui.generatorModel'],
  compute: 'computeModelGeneratorView'
})
