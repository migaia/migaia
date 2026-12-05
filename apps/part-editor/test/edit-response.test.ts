/**
 * The hosted editor answers `POST /__part/edit` with what the edit command reported, as the local
 * dev server does: the id of a generated node, the fields a generated form skipped, message keys
 * and values for undo. Only the server file paths stay on the server.
 */
import { describe, expect, it } from 'vitest'
import { editResponseMeta } from '../src/edit-response.ts'

describe('edit command response', () => {
  it('forwards every reported field except the server file paths', () => {
    expect(
      editResponseMeta({
        file: '/srv/slots/a/pages/form.json',
        files: ['/srv/slots/a/pages/form.json', '/srv/slots/a/messages/common.ts'],
        fragmentFile: '/srv/slots/a/fragments/x.json',
        messageFile: '/srv/slots/a/messages/common.ts',
        id: 'order-draft-form',
        skipped: ['lines'],
        affectedIds: ['order-draft-form'],
        messageKey: 'form.order-draft-form.submit',
        messageUnitId: 'common',
        previousValue: null,
        previousValues: { zh: null },
        previousTarget: { exists: false }
      })
    ).toEqual({
      id: 'order-draft-form',
      skipped: ['lines'],
      affectedIds: ['order-draft-form'],
      messageKey: 'form.order-draft-form.submit',
      messageUnitId: 'common',
      previousValue: null,
      previousValues: { zh: null },
      previousTarget: { exists: false }
    })
  })
})
