/** Shelves of projects kept out of the workspace grid (`<= 20` lines). */
import { defineHelper } from '@migaia/part-host'

/**
 * Shelf of a project the workspace grid leaves out: `archived` until unarchived, or `deleted` and
 * waiting for purge until restored. The catalog resource tags listed projects with it; the
 * workspace view and the restore effect branch on it.
 */
export const ProjectShelf = {
  archived: 'archived',
  deleted: 'deleted'
} as const

/** One project shelf. */
export type ProjectShelf = keyof typeof ProjectShelf

export default defineHelper({})
