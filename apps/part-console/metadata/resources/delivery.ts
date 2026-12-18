/** What the open project delivers: its builds, files and history. */
import { hashBytes, TsHeader } from '@migaia/part-contract'
import { defineResource } from '@migaia/part-host'
import { listOfProject, unwrapArrayField } from '../helpers/request-list.ts'
import { placeOf, placePath, type IPlaceParams } from '../helpers/request-place.ts'
import { postCommand, sendRequest } from '../helpers/request-send.ts'

/** Lists the project's builds and where each is deployed (`delivery.listBuilds`). */
export async function fetchBuilds(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant, workspace, project } = placeOf(params)
  if (tenant === '' || workspace === '' || project === '') return []
  return tagBuildEnvs(
    await postCommand(`${placePath(tenant, workspace)}/cmd/delivery.listBuilds`, { project })
  )
}

/** Parts of a `delivery.listBuilds` output read here. */
type IBuildsOutput = {
  readonly envs?: unknown
  readonly gate?: {
    readonly blockers?: Readonly<Record<string, unknown>>
    readonly approvals?: Readonly<Record<string, unknown>>
    readonly canDecide?: boolean
  }
}

/**
 * Builds of a `delivery.listBuilds` answer, newest first (the service lists them in key order,
 * oldest first), each with `envs`: the environments whose pointer names it, and, where policies
 * guard production, `gate`: what still holds that build back, its approval, and whether the reader
 * may decide. One pass over the pointers, one over the builds.
 */
function tagBuildEnvs(raw: unknown): readonly unknown[] {
  /** Command output. */
  const output = (raw as { readonly output?: IBuildsOutput } | undefined)?.output
  /** Environment pointers by name. */
  const pointers = (output?.envs ?? {}) as Readonly<
    Record<string, { readonly buildId?: unknown } | undefined>
  >
  /** Environments of each build id. */
  const envsOf = new Map<string, string[]>()
  for (const [env, pointer] of Object.entries(pointers)) {
    if (typeof pointer?.buildId !== 'string') continue
    /** Environments found so far for this build. */
    const list = envsOf.get(pointer.buildId)
    if (list === undefined) envsOf.set(pointer.buildId, [env])
    else list.push(env)
  }
  return [...unwrapArrayField(raw, 'builds')].reverse().map((b) => {
    /** Build id. */
    const id = String((b as { readonly id?: unknown }).id)
    return {
      ...(b as Record<string, unknown>),
      envs: envsOf.get(id) ?? [],
      ...gateOfBuild(output?.gate, id)
    }
  })
}

/** Policy state of build `id` as `{ gate }`; nothing while no policy says anything about it. */
function gateOfBuild(gate: IBuildsOutput['gate'], id: string) {
  /** What holds the build back. */
  const blockers = gate?.blockers?.[id]
  /** Its approval. */
  const approval = gate?.approvals?.[id]
  if (blockers === undefined && approval === undefined) return {}
  return {
    gate: {
      blockers: blockers ?? [],
      ...(approval === undefined ? {} : { approval }),
      canDecide: gate?.canDecide === true
    }
  }
}

/** Lists the project's files (`asset.list`). */
export function fetchAssets(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listOfProject(params, 'asset.list')
}

/** Lists the project timeline: named versions, releases and restores (`draft.history`). */
export function fetchHistory(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listOfProject(params, 'draft.history')
}

/**
 * Uploads a file as a project asset: the bytes go to `<base>/<content hash>` with the file's type
 * and the asset name in the `ts-asset-name` header. The service refuses a type the bytes do not
 * have; the answer is the same envelope as a command.
 */
export async function uploadAssetFile(args: {
  readonly base: string
  readonly name: string
  readonly file: Blob
}): Promise<unknown> {
  /** File content, which also names the upload path. */
  const bytes = new Uint8Array(await args.file.arrayBuffer())
  return sendRequest(`${args.base}/${await hashBytes(bytes)}`, {
    method: 'PUT',
    headers: {
      'content-type': args.file.type || 'application/octet-stream',
      [TsHeader.assetName]: encodeURIComponent(args.name)
    },
    body: bytes
  })
}

export default defineResource({
  operations: {
    builds: 'fetchBuilds',
    assets: 'fetchAssets',
    history: 'fetchHistory',
    upload: 'uploadAssetFile'
  },
  io: {
    builds: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    assets: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    history: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    upload: { input: 'catalog-upload-input', output: 'catalog-mutation-result' }
  },
  reads: ['builds', 'assets', 'history'],
  tags: {
    builds: ['service-data'],
    assets: ['service-data'],
    history: ['service-data']
  },
  invalidates: { upload: ['assets'] }
})
