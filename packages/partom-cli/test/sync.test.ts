import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  findProjectDir,
  hashBytesHex,
  mergeJsonThreeWay,
  syncPromote,
  syncPublish,
  syncPull,
  syncPush,
  syncRollback,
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
  /** Created dir path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** In-memory catalog transport double supporting tree revisions, blobs, libraries, and envs. */
class MemorySyncServer implements ISyncTransport {
  /** Current server revision. */
  rev = 0
  /** Path -> file bytes. */
  readonly files = new Map<string, Uint8Array>()
  /** Upstream path -> bytes for `--upstream` pull tests. */
  readonly upstreamFiles = new Map<string, Uint8Array>()
  /** Library id -> latest rev for `--update-libs` tests. */
  readonly libLatest = new Map<string, number>()
  /** Environment -> build stack for publish/promote/rollback tests. */
  readonly envStacks = new Map<
    string,
    { readonly buildId: string; readonly artifactHash: string }[]
  >()
  /** Blob table by hash. */
  readonly #blobs = new Map<string, Uint8Array>()

  /** Seeds a file directly on the remote tree (bumping `rev`). */
  seedFile(path: string, content: string): void {
    /** Encoded bytes. */
    const bytes = new TextEncoder().encode(content)
    this.#blobs.set(hashBytesHex(bytes), bytes)
    this.files.set(path, bytes)
    this.rev += 1
  }

  /** Seeds an upstream file for `--upstream` tests. */
  seedUpstream(path: string, content: string): void {
    /** Encoded bytes. */
    const bytes = new TextEncoder().encode(content)
    this.#blobs.set(hashBytesHex(bytes), bytes)
    this.upstreamFiles.set(path, bytes)
  }

  /** Returns the current or upstream tree manifest. */
  async getTree(_project: IProjectManifest, _since?: number, upstream?: boolean) {
    /** Target file map. */
    const map = upstream ? this.upstreamFiles : this.files
    return {
      rev: this.rev,
      files: [...map.entries()].map(([path, bytes]) => ({
        path,
        hash: hashBytesHex(bytes),
        size: bytes.byteLength
      })),
      deleted: []
    }
  }

  /** Returns raw bytes for a content hash. */
  async getBlob(_project: IProjectManifest, hash: string): Promise<Uint8Array> {
    /** Stored bytes. */
    const bytes = this.#blobs.get(hash)
    if (!bytes) throw new Error(`missing blob ${hash}`)
    return bytes
  }

  /** Commits changes when `input.base === this.rev`, otherwise returns a 409 revision conflict. */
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

  /** Resolves latest revision for a referenced library. */
  async resolveLibraryLatest(libId: string): Promise<number | undefined> {
    return this.libLatest.get(libId)
  }

  /** Publishes `rev` to `env`. */
  async publishEnv(_project: IProjectManifest, env: string, rev: number) {
    /** Published build ref. */
    const entry = { buildId: `b-rev-${rev}`, artifactHash: `sha-rev-${rev}` }
    const stack = this.envStacks.get(env) ?? []
    stack.push(entry)
    this.envStacks.set(env, stack)
    return entry
  }

  /** Promotes latest build from `fromEnv` to `toEnv` without rebuilding. */
  async promoteEnv(_project: IProjectManifest, fromEnv: string, toEnv: string) {
    /** Source environment head build. */
    const source = this.envStacks.get(fromEnv)?.at(-1)
    if (!source) throw new Error('ENV_UNPUBLISHED')
    const stack = this.envStacks.get(toEnv) ?? []
    stack.push(source)
    this.envStacks.set(toEnv, stack)
    return source
  }

  /** Rolls `env` back to its previous published build. */
  async rollbackEnv(_project: IProjectManifest, env: string) {
    /** Environment history stack. */
    const stack = this.envStacks.get(env) ?? []
    if (stack.length < 2) throw new Error('ENV_NO_PREVIOUS_BUILD')
    stack.pop()
    return stack.at(-1)!
  }
}

describe('partom sync: project dir check, conflict resolution, 3-way merge, and contract gate', () => {
  it('throws PROJECT_DIR_REQUIRED outside a project directory and merges non-conflicting JSON metadata', () => {
    /** Empty directory with no `part.project.json`. */
    const empty = makeDir('partom-no-proj-')
    expect(() => findProjectDir(empty)).toThrow(
      expect.objectContaining({ source: 'part.catalog', code: 'PROJECT_DIR_REQUIRED' })
    )

    /** Structured 3-way JSON merge keeps both non-overlapping edits cleanly. */
    const merged = mergeJsonThreeWay(
      { id: 'home', title: 'Old', props: { a: 1, b: 2 } },
      { id: 'home', title: 'Local Title', props: { a: 1, b: 2 } },
      { id: 'home', title: 'Old', props: { a: 1, b: 99 } }
    )
    expect(merged.conflicts).toEqual([])
    expect(merged.merged).toEqual({ id: 'home', title: 'Local Title', props: { a: 1, b: 99 } })
  })

  it('rejects push when local contract check reports errors without contacting remote server', async () => {
    /** Local project with an invalid effect importing a store directly. */
    const dir = makeDir('partom-bad-push-')
    const server = new MemorySyncServer()
    mkdirSync(join(dir, 'stores'), { recursive: true })
    mkdirSync(join(dir, 'effects'), { recursive: true })
    writeFileSync(join(dir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'bad' }))
    writeFileSync(
      join(dir, 'stores', 'x.ts'),
      `export const initial = { v: 1 }\nexport default defineStore({ initial: 'initial' })\n`
    )
    writeFileSync(
      join(dir, 'effects', 'oops.ts'),
      `import { initial } from '../stores/x.ts'\nexport function run() { return initial }\nexport default defineEffect({ run: 'run' })\n`
    )

    /** Push must fail at pre-push check before contacting remote server. */
    const res = await syncPush({ cwd: dir, transport: server })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toBe('check-failed')
    expect(server.rev).toBe(0)
  })

  it('handles two-user revision conflict, 3-way JSON merge, TS conflict reporting, dry-run, and env ops', async () => {
    /** Shared server and two local checkouts (`alice`, `bob`). */
    const server = new MemorySyncServer()
    server.seedFile(
      'part.project.json',
      JSON.stringify({ org: 'acme', project: 'orders' }, null, 2)
    )
    server.seedFile(
      'pages/home.json',
      JSON.stringify({ id: 'home', title: 'Orders', root: { id: 'r', part: 'shell' } }, null, 2)
    )
    /** Temporary library project folder referenced by `part.libs.lock.json`. */
    const libDir = makeDir('partom-lib-')
    writeFileSync(
      join(libDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'ui', library: true })
    )
    server.seedFile(
      'part.libs.lock.json',
      JSON.stringify(
        { version: 1, libraries: { 'acme/ui': { path: libDir, ref: 'latest', rev: 1 } } },
        null,
        2
      )
    )

    /** Alice's local checkout directory. */
    const aliceDir = makeDir('partom-alice-')
    /** Bob's local checkout directory. */
    const bobDir = makeDir('partom-bob-')
    writeFileSync(
      join(aliceDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'orders' })
    )
    writeFileSync(
      join(bobDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'orders' })
    )

    await syncPull({ cwd: aliceDir, transport: server })
    await syncPull({ cwd: bobDir, transport: server })

    // Alice edits `title` while `shell` part is still missing -> check-failed.
    writeFileSync(
      join(aliceDir, 'pages/home.json'),
      JSON.stringify({ id: 'home', title: 'Orders v2', root: { id: 'r', part: 'shell' } }, null, 2)
    )
    /** Blocked push before `shell` part exists. */
    const alicePush = await syncPush({ cwd: aliceDir, transport: server })
    expect(alicePush.ok).toBe(false)

    // Register local `shell` part in Alice's and Bob's checkouts; dry-run leaves server rev unchanged.
    /** Minimal valid part module source. */
    const partSrc =
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Shell', props: {}, events: [] })\nexport function Shell() { return null }\n"
    mkdirSync(join(aliceDir, 'parts/shell'), { recursive: true })
    writeFileSync(join(aliceDir, 'parts/shell/index.tsx'), partSrc)
    mkdirSync(join(bobDir, 'parts/shell'), { recursive: true })
    writeFileSync(join(bobDir, 'parts/shell/index.tsx'), partSrc)

    /** Server revision prior to dry-run check. */
    const revBeforeDryRun = server.rev
    /** Dry-run push reports changed files without mutating remote state. */
    const dryRun = await syncPush({ cwd: aliceDir, transport: server, dryRun: true })
    expect(dryRun.ok).toBe(true)
    if (dryRun.ok) {
      expect(dryRun.dryRun).toBe(true)
      expect(dryRun.changed).toContain('pages/home.json')
    }
    expect(server.rev).toBe(revBeforeDryRun)

    /** Alice's real push succeeds and advances remote revision. */
    const alicePushOk = await syncPush({ cwd: aliceDir, transport: server })
    expect(alicePushOk.ok).toBe(true)

    // Bob edits a different field on `pages/home.json` and hits 409 revision conflict with conflict path.
    /** Bob's local pre-conflict page JSON text. */
    const bobLocalHome = JSON.stringify(
      { id: 'home', title: 'Orders', extra: 'bob-note', root: { id: 'r', part: 'shell' } },
      null,
      2
    )
    writeFileSync(join(bobDir, 'pages/home.json'), bobLocalHome)
    /** Conflicting push from Bob against stale base revision. */
    const bobConflict = await syncPush({ cwd: bobDir, transport: server })
    expect(bobConflict.ok).toBe(false)
    if (!bobConflict.ok && bobConflict.reason === 'conflict') {
      expect(bobConflict.conflicts).toContain('pages/home.json')
      expect(bobConflict.currentRev).toBe(server.rev)
    }
    // Local checkout stays untouched on 409 conflict.
    expect(readFileSync(join(bobDir, 'pages/home.json'), 'utf8')).toBe(bobLocalHome)

    // Bob pulls: structured 3-way merge combines Alice's `title` and Bob's `extra` with zero conflicts.
    /** Bob's pull result merging non-conflicting JSON edits. */
    const bobPull = await syncPull({ cwd: bobDir, transport: server })
    expect(bobPull.conflicts).toEqual([])
    expect(bobPull.merged).toEqual(['pages/home.json'])
    /** Merged home page JSON on Bob's disk. */
    const mergedHome = JSON.parse(readFileSync(join(bobDir, 'pages/home.json'), 'utf8')) as {
      title: string
      extra: string
    }
    expect(mergedHome.title).toBe('Orders v2')
    expect(mergedHome.extra).toBe('bob-note')

    // Conflicting TypeScript source edits are reported explicitly instead of auto-merged.
    server.seedFile(
      'parts/shell/index.tsx',
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Shell', props: {}, events: [] })\nexport function Shell() { return 'remote' }\n"
    )
    writeFileSync(
      join(bobDir, 'parts/shell/index.tsx'),
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Shell', props: {}, events: [] })\nexport function Shell() { return 'local' }\n"
    )
    /** Pull reporting explicit conflict on the diverged TS file. */
    const tsConflictPull = await syncPull({ cwd: bobDir, transport: server })
    expect(tsConflictPull.conflicts).toContain('parts/shell/index.tsx')
    expect(readFileSync(join(bobDir, 'parts/shell/index.tsx'), 'utf8')).toContain("'local'")

    // `--update-libs` updates `acme/ui` from rev 1 -> rev 5 in `part.libs.lock.json`.
    server.libLatest.set('acme/ui', 5)
    /** Pull updating `latest` library lock revision. */
    const libPull = await syncPull({ cwd: bobDir, transport: server, updateLibs: true })
    expect(libPull.updatedLibs).toEqual(['acme/ui'])
    expect(
      (
        JSON.parse(readFileSync(join(bobDir, 'part.libs.lock.json'), 'utf8')) as {
          libraries: Record<string, { rev: number }>
        }
      ).libraries['acme/ui']?.rev
    ).toBe(5)

    // `--upstream` pulls new file from upstream template project.
    server.seedUpstream('pages/upstream-notice.json', JSON.stringify({ id: 'upstream-notice' }))
    /** Upstream merge pull result. */
    const upstreamPull = await syncPull({ cwd: bobDir, transport: server, upstream: true })
    expect(upstreamPull.updated).toContain('pages/upstream-notice.json')

    // publish -> promote -> rollback
    /** First dev build. */
    const p1 = await syncPublish(aliceDir, 'dev', server)
    /** Second dev build. */
    const p2 = await syncPublish(bobDir, 'dev', server)
    /** Promoted prod build matching `p2` artifact hash. */
    const promoted = await syncPromote(bobDir, 'dev', 'prod', server)
    expect(promoted.artifactHash).toBe(p2.artifactHash)
    /** Rolled back dev build restoring `p1` artifact hash. */
    const rolled = await syncRollback(bobDir, 'dev', server)
    expect(rolled.artifactHash).toBe(p1.artifactHash)
  })
})
