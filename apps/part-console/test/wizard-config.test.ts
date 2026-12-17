/**
 * The new-project wizard turns its toolchain, alias, registry and git rows into the scaffold
 * payload: bun projects ask for bun's formatter and type checker, blank rows are left out, and each
 * list keeps the order the user entered.
 */
import { describe, expect, it } from 'vitest'
import { toolchainPayload } from '../metadata/helpers/wizard-config.ts'

describe('wizard toolchain payload', () => {
  it('asks a bun project for bun fmt and bun check', () => {
    expect(
      toolchainPayload(
        {
          newProjectPackageManager: 'bun',
          newProjectLint: true,
          newProjectFormat: true,
          newProjectBunCheck: true
        },
        {}
      )
    ).toEqual({
      packageManager: 'bun',
      lint: true,
      format: true,
      formatter: 'bun',
      typeChecker: 'bun'
    })
  })

  it('keeps oxfmt and tsc for other package managers', () => {
    expect(
      toolchainPayload({ newProjectPackageManager: 'pnpm', newProjectBunCheck: true }, {})
    ).toEqual({ packageManager: 'pnpm', lint: true, format: true })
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
      pathAliases: { '@/*': './*', '~/*': './*' },
      registries: [{ scope: '@acme', url: 'https://npm.acme.dev/', tokenEnv: 'ACME_TOKEN' }],
      gitConfig: [{ key: 'core.autocrlf', value: 'false' }]
    })
  })
})
