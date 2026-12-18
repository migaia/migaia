/**
 * A form field that shows a stored error must clear that error when the user edits the field, so a
 * message about the old value never stays next to a corrected one.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readComposed } from './composed-metadata.ts'

/** One page node, as far as this check reads it. */
type INode = {
  readonly id?: string
  readonly bind?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly children?: readonly INode[]
}

/** Every node below `value`, in any child list or slot, depth first. */
function allNodes(value: unknown, out: INode[] = []): INode[] {
  if (value === null || typeof value !== 'object') return out
  if (typeof (value as INode).id === 'string') out.push(value as INode)
  for (const child of Object.values(value)) allNodes(child, out)
  return out
}

/** Page and fragment roots of the console, with their file names. */
function roots(): { readonly file: string; readonly root: INode }[] {
  /** Folders holding node trees. */
  const dirs = ['pages', 'fragments'].map((d) => join(import.meta.dirname, '..', 'metadata', d))
  return dirs.flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.json') && !f.endsWith('.schema.json'))
      .map((f) => ({ file: f, root: JSON.parse(readComposed(join(dir, f))).root as INode }))
  )
}

describe('field errors', () => {
  it('are cleared by the change of the field that shows them', () => {
    /** Fields that keep a stale error. */
    const stale: string[] = []
    for (const { file, root } of roots()) {
      for (const node of allNodes(root)) {
        /** Stored error the field shows. */
        const error = node.bind?.error as { store?: string; select?: string } | undefined
        if (error?.store === undefined || node.on?.change === undefined) continue
        /** Change steps as text. */
        const steps = JSON.stringify(node.on.change.steps ?? [])
        if (!steps.includes(`{"store":"${error.store}","select":"${error.select}"}`)) {
          stale.push(`${file}#${node.id}`)
        }
      }
    }
    expect(stale).toEqual([])
  })

  it('of the account forms are cleared by typing into any account field', () => {
    /** Profile page root. */
    const root = roots().find((r) => r.file === 'profile-outbox.json')!.root
    /** Account text fields that keep the refusal while typing. */
    const stale = allNodes(root)
      .filter((n) => String(n.id).startsWith('profile-') && n.on?.change !== undefined)
      .filter((n) => !JSON.stringify(n.on!.change!.steps).includes('"effect"'))
      .filter((n) => !JSON.stringify(n.on!.change!.steps).includes('"select":"accountError"'))
      .map((n) => n.id)
    expect(stale).toEqual([])
  })
})
