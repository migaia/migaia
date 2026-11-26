import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** Supported normative inline SVG icon names from the Tianshu design system. */
export const TianshuIconName = {
  grid: 'grid',
  users: 'users',
  layers: 'layers',
  log: 'log',
  gear: 'gear',
  search: 'search',
  moon: 'moon',
  sun: 'sun',
  plus: 'plus',
  undo: 'undo',
  redo: 'redo',
  eye: 'eye',
  chevrons: 'chevrons',
  logout: 'logout'
} as const

export type TianshuIconName = keyof typeof TianshuIconName

/** Props for `TianshuIcon`. */
export type ITianshuIconProps = {
  readonly name: TianshuIconName
  readonly size?: number
  readonly className?: string
}

/** Crisp 16px stroke-1.5 inline SVG icon matching the normative Tianshu visual reference. */
export function TianshuIcon(props: ITianshuIconProps): ReactElement {
  /** Pixel dimension for width and height. */
  const size = props.size ?? 16
  /** Shared inline SVG attributes. */
  const cls = cn('ts-ico', props.className)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cls}
      data-ts-icon={props.name}
    >
      {props.name === 'grid' ? (
        <>
          <rect x="2" y="2" width="5" height="5" rx="1" />
          <rect x="9" y="2" width="5" height="5" rx="1" />
          <rect x="2" y="9" width="5" height="5" rx="1" />
          <rect x="9" y="9" width="5" height="5" rx="1" />
        </>
      ) : props.name === 'users' ? (
        <>
          <circle cx="6" cy="5.5" r="2.5" />
          <path d="M1.5 13.5c.6-2.3 2.4-3.5 4.5-3.5s3.9 1.2 4.5 3.5" />
          <path d="M11 3.2a2.4 2.4 0 0 1 0 4.6M12.5 10.3c1 .5 1.7 1.6 2 3.2" />
        </>
      ) : props.name === 'layers' ? (
        <>
          <path d="M8 2 14 5 8 8 2 5Z" />
          <path d="m2 8 6 3 6-3M2 11l6 3 6-3" />
        </>
      ) : props.name === 'log' ? (
        <>
          <path d="M3 2.5h10v11H3z" />
          <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
        </>
      ) : props.name === 'gear' ? (
        <>
          <circle cx="8" cy="8" r="2.2" />
          <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
        </>
      ) : props.name === 'search' ? (
        <>
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </>
      ) : props.name === 'moon' ? (
        <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5Z" />
      ) : props.name === 'sun' ? (
        <>
          <circle cx="8" cy="8" r="2.8" />
          <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
        </>
      ) : props.name === 'plus' ? (
        <path d="M8 3v10M3 8h10" />
      ) : props.name === 'undo' ? (
        <>
          <path d="M5 4 2 7l3 3" />
          <path d="M2 7h8a4 4 0 0 1 0 8H8" />
        </>
      ) : props.name === 'redo' ? (
        <>
          <path d="M11 4 14 7l-3 3" />
          <path d="M14 7H6a4 4 0 0 0 0 8h2" />
        </>
      ) : props.name === 'eye' ? (
        <>
          <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
          <circle cx="8" cy="8" r="2" />
        </>
      ) : props.name === 'chevrons' ? (
        <path d="m5 6 3-3 3 3M5 10l3 3 3-3" />
      ) : (
        <>
          <path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6" />
          <path d="M10.5 5 13.5 8l-3 3M6 8h7.5" />
        </>
      )}
    </svg>
  )
}
