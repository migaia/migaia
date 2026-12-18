/**
 * Lucide glyphs the shadcn parts show by name: `shadcn:icon` renders one alone, `shadcn:button`
 * shows one before its label and `shadcn:nav-item` / `shadcn:nav-toggle` before their row label.
 * Part configs are plain literals, so all four repeat these names as their glyph options; add a
 * glyph here and to the four option lists together.
 */
import type { ComponentType, SVGProps } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Box,
  Building2,
  ChevronsUpDown,
  Database,
  FolderKanban,
  History,
  Info,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Map,
  Package,
  Palette,
  PanelRight,
  Plus,
  Redo2,
  Rocket,
  ScrollText,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  Undo2,
  User,
  Users,
  Workflow,
  X
} from 'lucide-react'
import { ownEntry } from './helpers.ts'

/** Component type of one glyph. */
export type IIconGlyph = ComponentType<SVGProps<SVGSVGElement>>

/** Glyphs by name. */
const ICON_GLYPHS = {
  search: Search,
  chevrons: ChevronsUpDown,
  close: X,
  undo: Undo2,
  redo: Redo2,
  info: Info,
  plus: Plus,
  trash: Trash2,
  back: ArrowLeft,
  dashboard: LayoutDashboard,
  users: Users,
  sliders: SlidersHorizontal,
  palette: Palette,
  logic: Workflow,
  layout: LayoutTemplate,
  languages: Languages,
  audit: ScrollText,
  settings: Settings,
  projects: FolderKanban,
  map: Map,
  box: Box,
  package: Package,
  database: Database,
  rocket: Rocket,
  history: History,
  org: Building2,
  user: User,
  shield: Shield,
  logout: LogOut,
  open: ArrowUpRight,
  panel: PanelRight
} as const satisfies Readonly<Record<string, IIconGlyph>>

/** Glyph shown for a missing or unknown name: nothing. */
function NoGlyph(): null {
  return null
}

/** Returns the glyph named `name`, or one that renders nothing when the name is absent or unknown. */
export function iconGlyph(name: string | undefined): IIconGlyph {
  return ownEntry(ICON_GLYPHS, name) ?? NoGlyph
}
