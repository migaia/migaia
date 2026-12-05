/**
 * The product admin example holds itself to the strict metadata discipline the console and the
 * editor follow: every page text comes from a message catalog, parts stay small and stateless or
 * declare why they escape, and units stay focused. A user copying the Demo starts from a project
 * the strict check accepts.
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'

/** Product admin example root. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')

describe('product admin strict check', () => {
  it('reports no error under the strict metadata discipline', async () => {
    /** Scanned example project. */
    const project = await scanProject(PRODUCT_ADMIN_DIR)
    expect(buildGraph(project).problems).toEqual([])
    /** Error findings of the strict check, as `code address` lines. */
    const errors = checkProject(project, { strict: true })
      .filter((finding) => finding.level === 'error')
      .map((finding) => `${finding.code} ${finding.address}`)
    expect(errors).toEqual([])
  })
})
