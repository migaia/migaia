import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  hashBytesHex,
  saveMetadataEdit,
  syncPull,
  type IProjectManifest,
  type ISyncTransport
} from '../src/sync/index.ts'

/** Temp directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temp directory tracked for cleanup. */
function makeDir(prefix: string): string {
  /** Created temp directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Minimal in-memory catalog server double for testing `server` metadata authority mode. */
class MemoryMetadataServer implements ISyncTransport {
  /** Current server revision. */
  rev = 0
  /** Stored project tree files keyed by relative path. */
  readonly files = new Map<string, Uint8Array>()
  /** Content-addressed blob map keyed by SHA-256 hex digest. */
  readonly #blobs = new Map<string, Uint8Array>()

  /** Seeds a file directly into the remote catalog tree and increments `rev`. */
  seedFile(path: string, content: string): void {
    /** Encoded UTF-8 bytes. */
    const bytes = new TextEncoder().encode(content)
    this.#blobs.set(hashBytesHex(bytes), bytes)
    this.files.set(path, bytes)
    this.rev += 1
  }

  /** Returns the current remote tree manifest. */
  async getTree(_project: IProjectManifest) {
    return {
      rev: this.rev,
      files: [...this.files.entries()].map(([path, bytes]) => ({
        path,
        hash: hashBytesHex(bytes),
        size: bytes.byteLength
      })),
      deleted: []
    }
  }

  /** Returns raw bytes for a content hash. */
  async getBlob(_project: IProjectManifest, hash: string): Promise<Uint8Array> {
    /** Stored blob bytes. */
    const bytes = this.#blobs.get(hash)
    if (!bytes) throw new Error(`missing blob ${hash}`)
    return bytes
  }

  /** Commits edits when `input.base === this.rev`, otherwise returns a 409 conflict. */
  async putTree(
    _project: IProjectManifest,
    input: {
      readonly base: number
      readonly changes: readonly {
        readonly path: string
        readonly hash: string
        readonly bytes: Uint8Array
      }[]
      readonly deletes: readonly string[]
    }
  ) {
    if (input.base !== this.rev) {
      return {
        ok: false as const,
        code: 'PROJECT_REVISION_CONFLICT' as const,
        currentRev: this.rev,
        conflicts: input.changes.map((c) => c.path)
      }
    }
    for (const change of input.changes) {
      this.#blobs.set(change.hash, change.bytes)
      this.files.set(change.path, change.bytes)
    }
    for (const del of input.deletes) this.files.delete(del)
    this.rev += 1
    return {
      ok: true as const,
      rev: this.rev,
      changed: input.changes.map((c) => c.path),
      deleted: input.deletes
    }
  }
}

/** Creates a minimal project checkout configured with `metadataMode` (`'files'` or `'server'`). */
function makeProjectCheckout(metadataMode: 'files' | 'server'): string {
  /** Checkout root directory. */
  const dir = makeDir(`partom-mode-${metadataMode}-`)
  mkdirSync(join(dir, 'pages'), { recursive: true })
  mkdirSync(join(dir, 'parts', 'box'), { recursive: true })
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'mode-demo', metadataMode }, null, 2)
  )
  writeFileSync(
    join(dir, 'parts', 'box', 'index.tsx'),
    "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [], container: true })\nexport function Box() { return null }\n"
  )
  writeFileSync(
    join(dir, 'pages', 'home.json'),
    JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: { id: 'root-box', part: 'box', props: { title: 'Initial' } }
      },
      null,
      2
    )
  )
  return dir
}

describe('Metadata authority modes (files vs server)', () => {
  it('writes editor mutations directly to local files in files mode', async () => {
    /** Local project configured in `files` authority mode. */
    const dir = makeProjectCheckout('files')
    /** Editor mutation result in `files` mode. */
    const res = await saveMetadataEdit({
      cwd: dir,
      command: 'add-node',
      payload: {
        page: 'home',
        parentId: 'root-box',
        node: { id: 'local-child', part: 'box', props: { title: 'Local Edit' } }
      }
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.mode).toBe('files')
      expect(res.changed).toContain('pages/home.json')
    }
    /** Updated local page JSON written directly on disk. */
    const page = JSON.parse(readFileSync(join(dir, 'pages', 'home.json'), 'utf8')) as {
      root: { children?: readonly { readonly id: string }[] }
    }
    expect(page.root.children?.map((c) => c.id)).toEqual(['local-child'])
  })

  it('saves editor mutations to the remote server in server mode and retrieves them via pull', async () => {
    /** Shared remote catalog server seeded with initial project files. */
    const server = new MemoryMetadataServer()
    server.seedFile(
      'part.project.json',
      JSON.stringify({ org: 'acme', project: 'mode-demo', metadataMode: 'server' }, null, 2)
    )
    server.seedFile(
      'parts/box/index.tsx',
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [], container: true })\nexport function Box() { return null }\n"
    )
    server.seedFile(
      'pages/home.json',
      JSON.stringify(
        {
          id: 'home',
          route: '/',
          root: { id: 'root-box', part: 'box', props: { title: 'Initial' } }
        },
        null,
        2
      )
    )

    /** Local developer checkout synchronized from the server. */
    const localDir = makeDir('partom-server-local-')
    writeFileSync(
      join(localDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'mode-demo', metadataMode: 'server' }, null, 2)
    )
    await syncPull({ cwd: localDir, transport: server })
    /** Revision after initial sync. */
    const baseRev = server.rev

    // Editor saves mutation to the server; local file remains unchanged until `pull`.
    /** Server-mode editor save result. */
    const saved = await saveMetadataEdit({
      cwd: localDir,
      command: 'add-node',
      payload: {
        page: 'home',
        parentId: 'root-box',
        node: { id: 'server-child', part: 'box', props: { title: 'Saved on Server' } }
      },
      transport: server
    })
    expect(saved.ok).toBe(true)
    if (saved.ok) {
      expect(saved.mode).toBe('server')
      expect(saved.rev).toBe(baseRev + 1)
      expect(saved.changed).toContain('pages/home.json')
    }

    /** Local `pages/home.json` prior to `syncPull` still has no children. */
    const beforePull = JSON.parse(readFileSync(join(localDir, 'pages', 'home.json'), 'utf8')) as {
      root: { children?: readonly { readonly id: string }[] }
    }
    expect(beforePull.root.children).toBeUndefined()

    // Stale-revision edit against the same server fails with 409 conflict.
    /** Conflicting edit using the outdated `baseRev`. */
    const staleEdit = await saveMetadataEdit({
      cwd: localDir,
      command: 'set-prop',
      payload: { page: 'home', nodeId: 'root-box', name: 'title', value: 'Stale' },
      transport: server,
      baseRev
    })
    expect(staleEdit.ok).toBe(false)
    if (!staleEdit.ok) {
      expect(staleEdit.reason).toBe('conflict')
      expect(staleEdit.currentRev).toBe(baseRev + 1)
    }

    // `partom pull` retrieves the server-saved edit into the local checkout.
    /** Pull result retrieving server-saved page metadata. */
    const pulled = await syncPull({ cwd: localDir, transport: server })
    expect(pulled.conflicts).toEqual([])
    expect(pulled.updated).toContain('pages/home.json')

    /** Local `pages/home.json` after `syncPull` contains the server-saved node. */
    const afterPull = JSON.parse(readFileSync(join(localDir, 'pages', 'home.json'), 'utf8')) as {
      root: { children?: readonly { readonly id: string }[] }
    }
    expect(afterPull.root.children?.map((c) => c.id)).toEqual(['server-child'])
  })
})
