/**
 * Project asset page journeys:
 *
 * - The page lists the project's assets, with a loading and an empty state;
 * - Uploading sends the chosen file's bytes under their content hash, names it after the file unless
 *   the user typed a name, and is busy while it runs; a failure stays inside the dialog;
 * - Deleting asks first; an asset still used by pages is not deleted until the user confirms again.
 */
import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeAssetsView } from '../metadata/derives/assets-view.ts'
import { runAssetDelete } from '../metadata/effects/asset-delete.ts'
import { runAssetOpenDelete } from '../metadata/effects/asset-open-delete.ts'
import { runAssetUpload } from '../metadata/effects/asset-upload.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { uploadAssetFile } from '../metadata/resources/delivery.ts'
import { readComposed } from './composed-metadata.ts'

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Session of a writer inside project `site` of workspace `shop` in tenant `acme`. */
function session(): Record<string, unknown> {
  return { locale: 'en', activeTenant: 'acme', activeWorkspace: 'shop', activeProject: 'site' }
}

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly when?: unknown
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly children?: readonly INode[]
}

/** Finds node `id` under `node`, depth first. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

/** Root node of the assets page. */
function assetsRoot(): INode {
  return (
    JSON.parse(readComposed(new URL('../metadata/pages/assets.json', import.meta.url))) as {
      readonly root: INode
    }
  ).root
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('asset list', () => {
  it('shows each asset with its size, type and reference', () => {
    /** View over one listed asset. */
    const view = computeAssetsView({
      session: { locale: 'en' },
      ui: {},
      catalog: {
        assets: [
          {
            id: 'sha256-abc',
            name: 'logo.png',
            type: 'image/png',
            size: 2048,
            createdAt: new Date().toISOString()
          }
        ],
        assetsStatus: 'ready'
      }
    })
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0]).toMatchObject({
      id: 'sha256-abc',
      name: 'logo.png',
      type: 'image/png',
      size: '2 KB',
      ref: 'asset:sha256-abc'
    })
    expect(view.hasAssets).toBe(true)
    expect(view.isEmpty).toBe(false)
  })

  it('says it is loading before the first answer and empty after one', () => {
    expect(
      computeAssetsView({ session: {}, ui: {}, catalog: { assets: [], assetsStatus: 'loading' } })
    ).toMatchObject({ loading: true, isEmpty: false })
    expect(
      computeAssetsView({ session: {}, ui: {}, catalog: { assets: [], assetsStatus: 'ready' } })
    ).toMatchObject({ loading: false, isEmpty: true })
  })
})

describe('asset upload', () => {
  it('asks for a file before sending anything', async () => {
    /** UI state without a chosen file. */
    const ui: Record<string, unknown> = { uploadAssetOpen: true, assetFile: null }
    /** Upload double. */
    const upload = vi.fn()
    await runAssetUpload({
      stores: { session: store(session()), ui: store(ui) },
      resources: { delivery: { upload } }
    })
    expect(upload).not.toHaveBeenCalled()
    expect(ui.assetFileError).toBe(tConsole('en', 'assets.fileRequired'))
  })

  it('sends the file named after itself, busy while it runs, then closes and says so', async () => {
    /** Chosen file. */
    const file = new File([new Uint8Array([1, 2, 3])], 'hero.png', { type: 'image/png' })
    /** UI state with the chosen file. */
    const ui: Record<string, unknown> = {
      uploadAssetOpen: true,
      assetFile: file,
      assetNameDraft: ''
    }
    /** Session state. */
    const s = session()
    /** Busy flag seen by the upload. */
    let busy: unknown
    /** Upload double answering success. */
    const upload = vi.fn(async () => {
      busy = ui.assetUploading
      return { ok: true }
    })
    await runAssetUpload({
      stores: { session: store(s), ui: store(ui) },
      resources: { delivery: { upload } }
    })
    expect(upload).toHaveBeenCalledWith({
      base: '/api/t/acme/w/shop/p/site/assets',
      name: 'hero.png',
      file
    })
    expect(busy).toBe(true)
    expect(ui.assetUploading).toBe(false)
    expect(ui.uploadAssetOpen).toBe(false)
    expect(ui.assetFile).toBeNull()
    expect(s.statusMessage).toBe(tConsole('en', 'assets.uploaded'))
  })

  it('keeps the dialog open and shows a failure inside it', async () => {
    /** Chosen file. */
    const file = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })
    /** UI state with the chosen file and a typed name. */
    const ui: Record<string, unknown> = {
      uploadAssetOpen: true,
      assetFile: file,
      assetNameDraft: 'brand'
    }
    /** Upload double answering a type mismatch. */
    const upload = vi.fn(async (_args: { readonly name: string }) => ({
      ok: false,
      error: { code: 'ASSET_TYPE_MISMATCH', message: 'type does not match' }
    }))
    await runAssetUpload({
      stores: { session: store(session()), ui: store(ui) },
      resources: { delivery: { upload } }
    })
    expect(upload.mock.calls[0]?.[0]).toMatchObject({ name: 'brand' })
    expect(ui.uploadAssetOpen).toBe(true)
    expect(String(ui.assetDialogError)).not.toBe('')
  })

  it('puts the bytes under their hash with the file type and name headers', async () => {
    /** Bytes of the file. */
    const bytes = new Uint8Array([7, 8, 9])
    /** Request the relay receives. */
    const seen: { url?: string; init?: RequestInit } = {}
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.url = url
      seen.init = init
      return new Response(JSON.stringify({ asset: { id: 'x' } }), { status: 201 })
    })
    /** Relay answer. */
    const answer = (await uploadAssetFile({
      base: '/api/t/acme/w/shop/p/site/assets',
      name: 'logo 1.png',
      file: new File([bytes], 'logo 1.png', { type: 'image/png' })
    })) as { readonly ok?: boolean }
    expect(answer.ok).toBe(true)
    expect(seen.url).toBe(`/api/t/acme/w/shop/p/site/assets/${await hashBytes(bytes)}`)
    expect(seen.init?.method).toBe('PUT')
    expect(seen.init?.headers).toMatchObject({
      'content-type': 'image/png',
      'ts-asset-name': 'logo%201.png'
    })
  })
})

describe('asset delete', () => {
  it('asks before deleting', async () => {
    /** UI state. */
    const ui: Record<string, unknown> = {}
    await runAssetOpenDelete({
      detail: { value: 'sha256-abc', name: 'logo.png' },
      stores: { ui: store(ui) }
    })
    expect(ui).toMatchObject({
      assetDeleteId: 'sha256-abc',
      assetDeleteName: 'logo.png',
      assetDeleteUsages: 0,
      assetDeleteOpen: true
    })
  })

  it('keeps an asset used by pages until the user confirms again', async () => {
    /** UI state of an open delete dialog. */
    const ui: Record<string, unknown> = { assetDeleteId: 'sha256-abc', assetDeleteOpen: true }
    /** Session state. */
    const s = session()
    /** Mutations sent. */
    const sent: { path: string; payload: Readonly<Record<string, unknown>> }[] = []
    /** Catalog double: refuses while used, deletes when forced. */
    const mutate = vi.fn(async (args: (typeof sent)[number]) => {
      sent.push(args)
      return args.payload.force === true
        ? { ok: true, output: { deleted: true, usages: 2, retained: true } }
        : { ok: true, output: { deleted: false, usages: 2, retained: false } }
    })
    /** Effect context. */
    const ctx = { stores: { session: store(s), ui: store(ui) }, resources: { catalog: { mutate } } }
    await runAssetDelete(ctx)
    expect(sent[0]).toEqual({
      path: '/api/t/acme/w/shop/cmd/asset.delete',
      payload: { project: 'site', id: 'sha256-abc' }
    })
    expect(ui.assetDeleteOpen).toBe(true)
    expect(ui.assetDeleteUsages).toBe(2)
    await runAssetDelete({ ...ctx, detail: { force: true } })
    expect(sent[1]?.payload).toEqual({ project: 'site', id: 'sha256-abc', force: true })
    expect(ui.assetDeleteOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'assets.deleted'))
  })
})

describe('asset page structure', () => {
  it('submits the upload dialog and confirms deletes in a dialog of its own', () => {
    /** Page root. */
    const root = assetsRoot()
    expect(findNode(root, 'assets-upload-form')?.on?.submit?.steps).toEqual([
      { effect: 'asset-upload' }
    ])
    expect(findNode(root, 'assets-file-picker')).toBeDefined()
    expect(findNode(root, 'assets-delete-dialog')).toBeDefined()
    expect(findNode(root, 'assets-delete-confirm')?.on?.press?.steps).toEqual([
      { effect: 'asset-delete' }
    ])
    // Opening the dialog forgets a file, name or error left from an earlier, cancelled upload.
    expect(findNode(root, 'assets-upload-btn')?.on?.press?.steps).toEqual([
      { set: { store: 'ui', select: 'assetFile' }, value: null },
      { set: { store: 'ui', select: 'assetNameDraft' }, value: '' },
      { set: { store: 'ui', select: 'assetFileError' }, value: '' },
      { set: { store: 'ui', select: 'assetDialogError' }, value: '' },
      { effect: 'open-dialog', args: { dialog: 'uploadAssetOpen' } }
    ])
    expect(JSON.stringify(findNode(root, 'assets-upload-error'))).toContain(
      'console:common.alertLead'
    )
    expect(findNode(root, 'assets-empty')?.when).toEqual({
      derive: 'assets-view',
      select: 'isEmpty'
    })
  })
})
