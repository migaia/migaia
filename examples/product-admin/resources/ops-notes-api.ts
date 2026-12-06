/**
 * Ops notes channel of the back office (`GET /ops/notes`, WebSocket): every operator's note reaches
 * every open dashboard. Sending goes through the same stream, so a page step or effect calls
 * `ops-notes-api.notes` with `{ text }`.
 */
import type { IStreamEvent, IStreamRequest } from '@migaia/part-runtime'
import { defineResource } from '@migaia/part-host'
import { ADMIN_API } from '../helpers/admin-api.ts'

/** One broadcast note. */
export type IOpsNote = {
  readonly id: string
  readonly text: string
  readonly at: string
}

/** Message a client sends: the note text, 1–500 characters after trimming. */
export type IOpsNoteDraft = {
  readonly text: string
}

/** Message the channel delivers: a note, or the refusal of this client's last message. */
export type IOpsNoteMessage = IOpsNote | { readonly error: string }

/** Notes the dashboard keeps, newest first. */
const OPS_NOTES_LIMIT = 30

/** Opens the ops notes channel; the runtime turns the `http` address into `ws`. */
export function openOpsNotes(): IStreamRequest {
  return { url: `${ADMIN_API}/ops/notes`, options: {} }
}

/**
 * Folds one message into the notes list: a note goes first and the list keeps at most
 * `OPS_NOTES_LIMIT` notes; a refusal leaves the list as it is. Each message copies at most that
 * fixed number of notes.
 */
export function foldOpsNotes(
  prev: readonly IOpsNote[] | undefined,
  event: IStreamEvent<IOpsNoteMessage>
): readonly IOpsNote[] {
  /** Notes so far. */
  const notes = prev ?? []
  if (!('id' in event.data)) return notes
  return [event.data, ...notes.slice(0, OPS_NOTES_LIMIT - 1)]
}

/** WebSocket stream resource of the ops notes channel. */
export default defineResource({
  operations: {
    notes: 'openOpsNotes'
  },
  streams: {
    notes: {
      transport: 'websocket',
      payload: 'IOpsNoteMessage',
      send: 'IOpsNoteDraft',
      fold: 'foldOpsNotes'
    }
  }
})
