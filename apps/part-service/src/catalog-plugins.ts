import type { IByteHandlers } from './command-http.ts'
import { AssetCommands } from './commands/asset.ts'
import type { ICommandContext, ICommandHandlers } from './commands/context.ts'
import type { CommandEngine } from './commands/engine.ts'
import { MaterialCommands } from './commands/material.ts'
import type { HistoryIndex } from './history-index.ts'
import { Material, scopeOfId } from './materials.ts'
import type { ICatalogCore } from './project-core.ts'
import type { CatalogStore } from './store.ts'

/** Materials and assets command/byte tables wired into `CatalogService`. */
export class CatalogPlugins {
  /** Material command table owner. */
  readonly #materials: MaterialCommands
  /** Asset command and byte route owner. */
  readonly #assets: AssetCommands

  /** Binds collaborators and constructs material/asset command handlers. */
  constructor(core: ICatalogCore) {
    this.#materials = new MaterialCommands(core)
    this.#assets = new AssetCommands(core)
  }

  /** Command handler tables registered with `CommandEngine`. */
  tables(): ICommandHandlers[] {
    return [this.#materials.table(), this.#assets.table()]
  }

  /** Byte upload/download routes registered with `CommandExits`. */
  bytes(store: CatalogStore, engine: CommandEngine, clock: () => number): IByteHandlers {
    return this.#assets.bytes(store, engine, clock)
  }

  /** Returns the `HistoryIndex` owning `materialId` for `history.annotate`. */
  async materialHistory(context: ICommandContext, materialId: string): Promise<HistoryIndex> {
    const scope = scopeOfId(
      materialId,
      context.scope.tenant as string,
      context.scope.workspace as string
    )
    const material = new Material(context.tx, materialId, scope!)
    return material.history
  }
}
