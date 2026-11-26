/** Class-name combiner backed by `clsx` and `tailwind-merge` for shadcn UI primitives. */
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Merges conditional class values and resolves conflicting Tailwind utility classes. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
