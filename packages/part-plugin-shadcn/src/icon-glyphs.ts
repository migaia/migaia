/**
 * Lucide glyphs the shadcn parts show by name: `shadcn:icon` renders one alone, `shadcn:button`
 * shows one before its label. Both parts declare exactly these names as their `name` / `icon`
 * options; add a glyph here and to both option lists together.
 */
import type { ComponentType, SVGProps } from 'react'
import { ChevronsUpDown, Info, Plus, Redo2, Search, Trash2, Undo2, X } from 'lucide-react'
import { ownEntry } from './helpers.ts'

/** Component type of one glyph. */
export type IIconGlyph = ComponentType<SVGProps<SVGSVGElement>>

/** Glyphs by name. */

const ICON_GLYPHS: Readonly<Record<string, IIconGlyph>> = {
  search: Search,
  chevrons: ChevronsUpDown,
  close: X,
  undo: Undo2,
  redo: Redo2,
  info: Info,
  plus: Plus,
  trash: Trash2
}

/** Glyph shown for a missing or unknown name: nothing. */
function NoGlyph(): null {
  return null
}

/** Returns the glyph named `name`, or one that renders nothing when the name is absent or unknown. */
export function iconGlyph(name: string | undefined): IIconGlyph {
  return ownEntry(ICON_GLYPHS, name) ?? NoGlyph
}
