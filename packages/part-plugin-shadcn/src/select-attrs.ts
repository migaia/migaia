/**
 * Attributes a `shadcn:select` root hands to its trigger. Radix Select renders no element of its
 * own, so the attributes metadata and the field layer put on the root node (`id`, `name`,
 * `aria-invalid`, `data-field`) would be lost; the trigger, the element the user focuses, carries
 * them instead.
 */
import { createContext } from 'react'

/** Root node attributes for the select trigger; empty outside a select. */
export const SelectRootAttrs = createContext<Readonly<Record<string, unknown>>>({})
