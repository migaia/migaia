/**
 * Clean stop of `part-editor serve`: Ctrl+C or a kill signal stops the editor server, which closes
 * each project's preview dev server and removes its temporary workspace, then exits.
 */

/** Server part this module needs: its stop. */
type IStoppable = { readonly stop: () => Promise<void> }

/** Process part this module needs: signal listeners and exit. */
type ISignalProcess = {
  readonly once: (event: 'SIGINT' | 'SIGTERM', listener: () => void) => unknown
  readonly exit: (code: number) => void
}

/** Signals that stop the server. */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM'] as const

/**
 * Stops `server` and exits `proc` with code 0 on the first stop signal. A failed stop is reported
 * and exits with code 1, so the process never hangs on a signal.
 */
export function stopOnSignal(server: IStoppable, proc: ISignalProcess): void {
  for (const signal of STOP_SIGNALS) proc.once(signal, () => void stopAndExit(server, proc))
}

/** Stops `server`, then exits `proc`: 0 after a clean stop, 1 after a reported failure. */
async function stopAndExit(server: IStoppable, proc: ISignalProcess): Promise<void> {
  try {
    await server.stop()
  } catch (error) {
    console.error(error)
    proc.exit(1)
    return
  }
  proc.exit(0)
}
