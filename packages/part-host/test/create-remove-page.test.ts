/**
 * Pages are created and removed like units, so the agent (MCP `create_unit` / `remove_unit` with a
 * `page:<id>` address) and the editor add and delete pages the same way. A new page has its route
 * (`/<id>` unless given), an optional title, and an empty column stack as root. A page that exists
 * is not overwritten, and the last page of a project is never removed.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createUnit, removeUnit, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project root with the single page `home`. */
function onePageProject(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'create-remove-page-'))
  roots.push(root)
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(
    join(root, 'pages/home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'home-root', part: 'shadcn:stack' } })
  )
  return root
}

describe('pages as units', () => {
  it('creates a page with its route, title and an empty root, then removes it', async () => {
    /** Project root. */
    const root = onePageProject()
    /** Create result. */
    const created = createUnit(root, {
      kind: 'page',
      id: 'orders',
      config: { route: '/orders/list', title: 'Orders' }
    })
    expect(created).toMatchObject({ ok: true, address: 'page:orders' })
    expect(JSON.parse(readFileSync(join(root, 'pages/orders.json'), 'utf8'))).toEqual({
      id: 'orders',
      route: '/orders/list',
      title: 'Orders',
      root: {
        id: 'orders-root',
        part: 'shadcn:stack',
        props: { direction: 'column', gap: '4' },
        children: []
      }
    })
    createUnit(root, { kind: 'page', id: 'about' })
    expect(JSON.parse(readFileSync(join(root, 'pages/about.json'), 'utf8')).route).toBe('/about')
    expect((await scanProject(root)).pages.map((page) => page.id).sort()).toEqual([
      'about',
      'home',
      'orders'
    ])

    expect(await removeUnit(root, 'page:orders')).toMatchObject({
      ok: true,
      address: 'page:orders'
    })
    expect(existsSync(join(root, 'pages/orders.json'))).toBe(false)
  })

  it('keeps an existing page and the last page', async () => {
    /** Project root. */
    const root = onePageProject()
    expect(() => createUnit(root, { kind: 'page', id: 'home' })).toThrow(
      expect.objectContaining({ code: 'UNIT_EXISTS' })
    )
    await expect(removeUnit(root, 'page:home')).rejects.toMatchObject({
      code: 'EDIT_INVALID_COMMAND'
    })
    expect(existsSync(join(root, 'pages/home.json'))).toBe(true)
    await expect(removeUnit(root, 'page:missing')).rejects.toMatchObject({
      code: 'EDIT_TARGET_NOT_FOUND'
    })
  })
})
