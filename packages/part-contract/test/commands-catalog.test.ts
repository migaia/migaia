import { describe, expect, it } from 'vitest'
import { toCatalogSchema } from '../src/index.ts'
import {
  commandCatalog,
  commandNameOfTool,
  commandRoute,
  Commands,
  commandTool
} from '../src/commands/index.ts'

describe('command catalog', () => {
  it('lists catalog entries in command order with the definitions schemas', () => {
    const catalog = commandCatalog()
    const listed = Object.values(Commands).filter((d) => d.cliOnly !== true && d.devOnly !== true)
    expect(catalog.map((e) => e.name)).toEqual(listed.map((d) => d.name))
    expect(catalog.map((e) => e.name)).not.toContain('org.bootstrap')
    for (const entry of catalog) {
      const definition = Commands[entry.name]
      expect(entry.input).toBe(toCatalogSchema(definition.input))
      expect(entry.output).toBe(toCatalogSchema(definition.output))
      expect(entry.idempotency).toBe(definition.idempotency)
      expect(entry.route).toBe(commandRoute(definition))
      expect(entry.route.length).toBeGreaterThan(0)
    }
    expect(commandCatalog()).toEqual(catalog)
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog)
  })
})

describe('MCP tools', () => {
  it('maps commands to reversible tool names', () => {
    expect(commandTool(Commands['draft.save']).name).toBe('draft_save')
    const tools = Object.values(Commands).map((d) => commandTool(d))
    for (const tool of tools) expect(tool.name).toMatch(/^[A-Za-z0-9_]{1,64}$/)
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length)
    for (const definition of Object.values(Commands)) {
      const tool = commandTool(definition)
      expect(commandNameOfTool(tool.name)).toBe(definition.name)
      expect(tool.annotations.readOnlyHint).toBe(definition.kind === 'read')
      expect(tool.inputSchema.type).toBe('object')
    }
    expect(commandNameOfTool('nope')).toBeUndefined()
  })
})
