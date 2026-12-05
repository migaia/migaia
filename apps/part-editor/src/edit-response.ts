/**
 * Response metadata of the hosted `POST /__part/edit` route. It forwards what the edit command
 * reported, as the local dev server does, so the editor sees the same answer in both modes.
 */

/**
 * Edit command result fields that name files on the server (absolute slot paths). They mean nothing
 * to the browser and would expose the server layout, so they are never forwarded.
 */
const SERVER_FILE_FIELDS: ReadonlySet<string> = new Set([
  'file',
  'files',
  'fragmentFile',
  'messageFile'
])

/**
 * Fields of edit command result `result` to send to the editor: everything the command reported (a
 * generated node `id`, `skipped` form fields, message keys, undo values) except the server file
 * paths.
 */
export function editResponseMeta(
  result: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(result).filter(([field]) => !SERVER_FILE_FIELDS.has(field))
  )
}
