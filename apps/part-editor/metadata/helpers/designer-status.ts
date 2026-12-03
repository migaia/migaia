/**
 * Status bar states of the layout designer writes. Each designer effect applies them to its own
 * `ui` store, so every store write stays inside the effect that declares it.
 */
import { defineHelper } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'

/** UI state with a write shown as started. */
export function writingStatus(u: IUiState): IUiState {
  return {
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: u.writeStatus.lastWriteMs, paintMs: undefined }
  }
}

/** UI state showing the outcome of a write, with the server error when it failed. */
export function writtenStatus(u: IUiState, ok: boolean, error: string | undefined): IUiState {
  return {
    ...u,
    writeStatus: {
      phase: ok ? 'saved' : 'error',
      error,
      lastWriteMs: u.writeStatus.lastWriteMs,
      paintMs: u.writeStatus.paintMs
    }
  }
}

export default defineHelper({})
