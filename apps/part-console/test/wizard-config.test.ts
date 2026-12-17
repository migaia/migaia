/**
 * The new-project wizard turns its toolchain, alias, registry and git rows into the scaffold
 * payload: one tool per job (linter, formatter, type checker), blank rows are left out, and each
 * list keeps the order the user entered.
 */
import { describe, expect, it } from 'vitest'
import { toolchainPayload } from '../metadata/helpers/wizard-config.ts'

describe('wizard toolchain payload', () => {
  it('sends one tool per job: the chosen linter, formatter and type checker', () => {
    expect(
      toolchainPayload(
        {
          newProjectPackageManager: 'bun',
          newProjectLinter: 'oxlint',
          newProjectFormatter: 'bun',
          newProjectTypeChecker: 'oxlint'
        },
        {}
      )
    ).toEqual({
      packageManager: 'bun',
      lint: true,
      format: true,
      formatter: 'bun',
      typeChecker: 'oxlint'
    })
  })

  it('leaves out the formatter and lint when the user picks none', () => {
    expect(
      toolchainPayload(
        {
          newProjectPackageManager: 'pnpm',
          newProjectLinter: 'none',
          newProjectFormatter: 'none',
          newProjectTypeChecker: 'tsc'
        },
        {}
      )
    ).toEqual({ packageManager: 'pnpm', lint: false, format: false, typeChecker: 'tsc' })
  })

  it('falls back to oxfmt and tsc when a choice no longer fits the package manager or linter', () => {
    expect(
      toolchainPayload(
        {
          newProjectPackageManager: 'pnpm',
          newProjectLinter: 'none',
          newProjectFormatter: 'bun',
          newProjectTypeChecker: 'oxlint'
        },
        {}
      )
    ).toEqual({
      packageManager: 'pnpm',
      lint: false,
      format: true,
      formatter: 'oxfmt',
      typeChecker: 'tsc'
    })
  })

  it('sends the filled alias, registry and git rows in order', () => {
    expect(
      toolchainPayload(
        { newProjectPackageManager: 'npm' },
        {
          wizardAliases: [
            { key: 'r1', pattern: '@/*', target: './*' },
            { key: 'r2', pattern: '', target: '' },
            { key: 'r3', pattern: '~/*', target: '' }
          ],
          wizardRegistries: [
            { key: 'r4', scope: '', url: '', tokenEnv: '' },
            { key: 'r5', scope: '@acme', url: 'https://npm.acme.dev/', tokenEnv: 'ACME_TOKEN' }
          ],
          wizardGitConfig: [
            { key: 'r6', name: 'core.autocrlf', value: 'false' },
            { key: 'r7', name: '', value: 'x' }
          ]
        }
      )
    ).toEqual({
      packageManager: 'npm',
      lint: true,
      format: true,
      formatter: 'oxfmt',
      typeChecker: 'tsc',
      pathAliases: { '@/*': './*', '~/*': './*' },
      registries: [{ scope: '@acme', url: 'https://npm.acme.dev/', tokenEnv: 'ACME_TOKEN' }],
      gitConfig: [{ key: 'core.autocrlf', value: 'false' }]
    })
  })
})
