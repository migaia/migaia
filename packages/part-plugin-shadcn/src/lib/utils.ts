/** Class-name combiner backed by `clsx` for shadcn UI primitives. */
import { clsx, type ClassValue } from 'clsx'

/** Merges conditional class values into one space-separated string. */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs)
}
