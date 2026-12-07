/**
 * Applying an inspector section the human did not change keeps what another author (an agent, a
 * generated form) stored on the node: a form without an engine uses the built-in form runtime and
 * stays engine-less, and a visibility condition the inspector cannot show (`$eq` on a form field)
 * is not erased by applying the empty visibility fields.
 */
import { describe, expect, it } from 'vitest'
import { extrasPatch } from '../metadata/helpers/extras-patch.ts'
import { nodeExtrasFields } from '../metadata/helpers/extras-fields.ts'
import type { INode } from '../metadata/types.ts'

/** Generated form node: built-in runtime (no engine) with a discriminated branch map. */
const FORM: INode = {
  id: 'signup-form',
  part: 'shadcn:stack',
  form: { model: 'signup', discriminator: 'plan', branches: { free: [], pro: ['company'] } }
} as unknown as INode

/** Field group shown only for the `pro` plan. */
const COMPANY: INode = {
  id: 'company-group',
  part: 'shadcn:stack',
  when: { $eq: [{ $field: 'plan' }, 'pro'] }
} as unknown as INode

describe('applying unchanged inspector sections', () => {
  it('keeps a built-in form engine-less and keeps its branches', () => {
    /** Patch of the form section with the shown values. */
    const patch = extrasPatch('form', nodeExtrasFields(FORM), FORM)
    expect(patch.value).toEqual({
      model: 'signup',
      discriminator: 'plan',
      branches: { free: [], pro: ['company'] }
    })
  })

  it('keeps a stored engine', () => {
    /** Form on the lightweight engine. */
    const mini = { ...FORM, form: { model: 'signup', engine: 'mini' } } as unknown as INode
    expect(extrasPatch('form', nodeExtrasFields(mini), mini).value).toEqual({
      model: 'signup',
      engine: 'mini'
    })
  })

  it('keeps a visibility condition the inspector cannot show', () => {
    expect(extrasPatch('when', nodeExtrasFields(COMPANY), COMPANY).value).toEqual(COMPANY.when)
  })
})
