/**
 * The Demo ops notes channel (`GET /demo/admin/ops/notes`, WebSocket): a client sends `{ text }`; a
 * text of 1–500 characters after trimming is broadcast to every open socket as `{ id, text, at }`.
 * Anything else gets `{ error: 'NOTE_INVALID' }` on the sending socket only. Notes are not stored:
 * a client that connects later sees only new ones.
 */
import { DEMO_ADMIN_MOUNT, DEMO_OPS_NOTES, DemoAdminCode, DemoNotes } from './text.ts'

/** The part of a server socket the channel uses. */
export type IOpsNoteSocket = {
  send(text: string): unknown
  close(code?: number, reason?: string): void
}

/** One broadcast note. */
export type IOpsNote = { readonly id: string; readonly text: string; readonly at: string }

/** Path of the channel below the service root, for comparing with a request path. */
const NOTES_PATH = `/${[...DEMO_ADMIN_MOUNT, ...DEMO_OPS_NOTES].join('/')}`

/** Answer sent to a socket whose message is not a valid note. */
const INVALID_ANSWER = JSON.stringify({ error: DemoAdminCode.noteInvalid })

/** Whether `request` asks to open the notes channel. */
export function isOpsNotesRequest(request: Request): boolean {
  return request.method === 'GET' && new URL(request.url).pathname === NOTES_PATH
}

/** Trimmed note text of message `raw`, or undefined when it is not a valid note. */
function noteText(raw: string): string | undefined {
  /** Parsed message. */
  let message: unknown
  try {
    message = JSON.parse(raw)
  } catch {
    // Not JSON: the sender gets NOTE_INVALID, which is the report of this error.
    return undefined
  }
  if (typeof message !== 'object' || message === null) return undefined
  /** Declared text. */
  const text = (message as { readonly text?: unknown }).text
  if (typeof text !== 'string') return undefined
  /** Text without surrounding blanks. */
  const trimmed = text.trim()
  return trimmed.length === 0 || trimmed.length > DemoNotes.maxLength ? undefined : trimmed
}

/** Open sockets of the notes channel for one service start. */
export class OpsNoteHub {
  /** Open sockets. */
  readonly #sockets = new Set<IOpsNoteSocket>()
  /** Id of this start, so note ids of two starts never collide in a client's list. */
  readonly #bootId = crypto.randomUUID().replaceAll('-', '')
  /** Sequence of the last note; numbers note ids. */
  #seq = 0

  /** Adds a socket that just opened. */
  join(socket: IOpsNoteSocket): void {
    this.#sockets.add(socket)
  }

  /** Forgets a socket that closed. */
  leave(socket: IOpsNoteSocket): void {
    this.#sockets.delete(socket)
  }

  /** Broadcasts the note in `raw`, or answers `NOTE_INVALID` to `socket` alone. Binary is invalid. */
  receive(socket: IOpsNoteSocket, raw: string | Uint8Array): void {
    /** Note text, when valid. */
    const text = typeof raw === 'string' ? noteText(raw) : undefined
    if (text === undefined) {
      socket.send(INVALID_ANSWER)
      return
    }
    this.#seq += 1
    /** Broadcast note. */
    const note: IOpsNote = {
      id: `${this.#bootId}-${this.#seq}`,
      text,
      at: new Date().toISOString()
    }
    /** Encoded note. */
    const frame = JSON.stringify(note)
    for (const open of this.#sockets) open.send(frame)
  }

  /** Closes every socket with "going away", so a stopping server has no connection left open. */
  close(): void {
    // A Set may drop the entry being visited, so closing while iterating is safe.
    for (const socket of this.#sockets) socket.close(DemoNotes.goingAwayCode)
    this.#sockets.clear()
  }
}
