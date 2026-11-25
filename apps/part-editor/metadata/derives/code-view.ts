/**
 * Code tab projection: formats the selected node's page JSON metadata and generated React TSX.
 */
import { defineDerive } from '@migaia/part-host'

/** Projects formatted metadata JSON and generated TSX code strings. */
export function computeCodeView(stores: {
  readonly project: { readonly codeData: { readonly metadata?: unknown; readonly code: string } }
}) {
  const { metadata, code } = stores.project.codeData
  return {
    metadataJson: metadata ? JSON.stringify(metadata, null, 2) : '(select a node)',
    generatedCode: code || '(no generated code)'
  }
}

export default defineDerive({
  reads: ['project.codeData'],
  compute: 'computeCodeView'
})
