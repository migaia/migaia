/**
 * Files `partom import` writes: one `http-api` description per tag and one `model` description per
 * model, all JSON data. No code is generated; a project installs the tables through a plugin body's
 * `httpApis` and the models through `models`.
 */
import { HTTP_API_KIND, type IHttpApiDescriptor, type IHttpOperation } from '@migaia/part-contract'
import type { IImportPlan, IModelPlan, ITablePlan } from './mapping.ts'
import { GeneratedText } from './text.ts'

/** A file to write: path relative to the output directory and its JSON body text. */
export type IGeneratedFile = { readonly path: string; readonly body: string }

/**
 * JSON text of a description. Two-space indentation is required: ownership of a JSON file hashes
 * exactly this form (see `writeGenerated`).
 */
function jsonText(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

/** The `model` description of one model. */
function modelFile(model: IModelPlan): IGeneratedFile {
  return {
    path: model.file,
    body: jsonText({
      kind: GeneratedText.modelKind,
      id: model.id,
      model: {
        schema: model.jsonSchema,
        key: model.key,
        ...(Object.keys(model.display).length === 0 ? {} : { display: model.display })
      }
    })
  }
}

/** The `http-api` description of one tag's operations. */
function tableFile(plan: IImportPlan, table: ITablePlan): IGeneratedFile {
  /** Operations by name, in document order. */
  const operations: Record<string, IHttpOperation> = {}
  for (const entry of table.operations)
    Object.defineProperty(operations, entry.name, {
      value: entry.operation,
      enumerable: true,
      writable: true,
      configurable: true
    })
  /** The description. */
  const descriptor: IHttpApiDescriptor = {
    kind: HTTP_API_KIND,
    id: table.id,
    ...(plan.title === undefined ? {} : { title: plan.title }),
    baseUrl: plan.baseUrl,
    operations
  }
  return { path: table.file, body: jsonText(descriptor) }
}

/** Every file of an import plan, in a stable order: models, then tables. */
export function generatedFiles(plan: IImportPlan): IGeneratedFile[] {
  return [...plan.models.map(modelFile), ...plan.tables.map((table) => tableFile(plan, table))]
}
