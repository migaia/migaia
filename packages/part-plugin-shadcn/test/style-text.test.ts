/**
 * People read style units in the project map, so each title and description is there in Chinese and
 * in English.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Folder of the style units. */
const STYLES = join(import.meta.dirname, '../src/styles')

describe('style units', () => {
  it('name and describe themselves in both languages', async () => {
    /** Units with a text in one language only. */
    const single: string[] = []
    for (const file of readdirSync(STYLES)) {
      const { title, description } = (await import(join(STYLES, file))).default
      for (const text of [title, description])
        if (text !== undefined && (text.zh === undefined || text.en === undefined))
          single.push(file)
    }
    expect(single).toEqual([])
  })
})
