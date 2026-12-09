/**
 * Page writes around a server edit command. A page write may still wait (debounced or in flight)
 * when an effect sends a command: it would land after the command and drop the command's change, so
 * the draft page is saved first. After the command the page read back may lack draft edits made
 * meanwhile (see `landed-page.ts`); the landed page is then written again.
 */
import { defineHelper } from '@migaia/part-host'
import type { IProjectResourceMap } from '../.generated/project-types.d.ts'
import type { IPage } from '../types.ts'

/** The editor's dev-server resource. */
type IDevServer = IProjectResourceMap['dev-server']

/** Saves draft page `page` of `project` at once when a page write is still waiting. */
export async function savePendingPage(
  devServer: IDevServer,
  project: string,
  page: IPage
): Promise<void> {
  if (await devServer.isWriting({ project })) {
    await devServer.writePage({ project, page, immediate: true })
  }
}

/** Writes `landed` again when it holds draft edits the page `stored` by the command lacks. */
export async function writeLandedPage(
  devServer: IDevServer,
  project: string,
  landed: IPage,
  stored: IPage
): Promise<void> {
  if (landed !== stored && JSON.stringify(landed) !== JSON.stringify(stored)) {
    await devServer.writePage({ project, page: landed })
  }
}

export default defineHelper({})
