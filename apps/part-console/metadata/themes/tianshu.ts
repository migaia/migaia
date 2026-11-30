import { defineTheme } from '@migaia/part-host'

/**
 * Normative 天枢 (Tianshu) visual tokens matching `tianshu-reference.html` verbatim: spacing scale
 * (4–64px), radii (6/10/999px), rail width (248px), header height (56px), font stacks, motion
 * timings, and exact dark/light OKLCH palette.
 */
export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: {
      '--s1': '4px',
      '--s2': '8px',
      '--s3': '12px',
      '--s4': '16px',
      '--s5': '20px',
      '--s6': '24px',
      '--s8': '32px',
      '--s10': '40px',
      '--s12': '48px',
      '--s16': '64px',
      '--r-ctl': '6px',
      '--r-panel': '10px',
      '--r-pill': '999px',
      '--radius': '6px',
      '--radius-panel': '10px',
      '--font':
        'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
      '--mono': 'ui-monospace, "SF Mono", Menlo, monospace',
      '--ease-out': 'cubic-bezier(.2,.7,.2,1)',
      '--t-fast': '120ms',
      '--t-med': '180ms',
      '--rail-w': '256px',
      '--header-h': '52px',
      '--bg': 'oklch(0.16 0.018 262)',
      '--bg-rail': 'oklch(0.18 0.02 262)',
      '--surface': 'oklch(0.205 0.02 262)',
      '--surface-2': 'oklch(0.235 0.022 262)',
      '--surface-3': 'oklch(0.27 0.024 262)',
      '--line': 'oklch(0.31 0.02 262)',
      '--line-soft': 'oklch(0.255 0.018 262)',
      '--text': 'oklch(0.95 0.008 85)',
      '--text-2': 'oklch(0.77 0.012 262)',
      '--text-3': 'oklch(0.6 0.014 262)',
      '--accent': 'oklch(0.83 0.12 85)',
      '--accent-ink': 'oklch(0.22 0.03 85)',
      '--accent-soft': 'oklch(0.83 0.12 85 / 0.14)',
      '--accent-glow': '0 0 0 3px oklch(0.83 0.12 85 / 0.18), 0 0 14px oklch(0.83 0.12 85 / 0.35)',
      '--indigo': 'oklch(0.72 0.09 275)',
      '--teal': 'oklch(0.78 0.09 195)',
      '--rose': 'oklch(0.72 0.11 10)',
      '--ok': 'oklch(0.74 0.09 155)',
      '--warn': 'oklch(0.8 0.1 75)',
      '--danger': 'oklch(0.68 0.13 25)',
      '--glass': 'oklch(0.2 0.02 262 / 0.72)',
      '--shadow-pop': '0 16px 40px oklch(0.08 0.02 262 / 0.55)',
      '--background': 'oklch(0.16 0.018 262)',
      '--foreground': 'oklch(0.95 0.008 85)',
      '--card': 'oklch(0.205 0.02 262)',
      '--card-foreground': 'oklch(0.95 0.008 85)',
      '--popover': 'oklch(0.205 0.02 262)',
      '--popover-foreground': 'oklch(0.95 0.008 85)',
      '--primary': 'oklch(0.83 0.12 85)',
      '--primary-foreground': 'oklch(0.22 0.03 85)',
      '--secondary': 'oklch(0.235 0.022 262)',
      '--secondary-foreground': 'oklch(0.77 0.012 262)',
      '--muted': 'oklch(0.235 0.022 262)',
      '--muted-foreground': 'oklch(0.6 0.014 262)',
      '--destructive': 'oklch(0.68 0.13 25)',
      '--destructive-foreground': 'oklch(0.16 0.018 262)',
      '--border': 'oklch(0.31 0.02 262)',
      '--input': 'oklch(0.31 0.02 262)',
      '--ring': 'oklch(0.83 0.12 85)',
      '--sidebar': 'oklch(0.18 0.02 262)',
      '--sidebar-foreground': 'oklch(0.95 0.008 85)',
      '--sidebar-border': 'oklch(0.255 0.018 262)'
    },
    light: {
      '--s1': '4px',
      '--s2': '8px',
      '--s3': '12px',
      '--s4': '16px',
      '--s5': '20px',
      '--s6': '24px',
      '--s8': '32px',
      '--s10': '40px',
      '--s12': '48px',
      '--s16': '64px',
      '--r-ctl': '6px',
      '--r-panel': '10px',
      '--r-pill': '999px',
      '--radius': '6px',
      '--radius-panel': '10px',
      '--font':
        'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
      '--mono': 'ui-monospace, "SF Mono", Menlo, monospace',
      '--ease-out': 'cubic-bezier(.2,.7,.2,1)',
      '--t-fast': '120ms',
      '--t-med': '180ms',
      '--rail-w': '256px',
      '--header-h': '52px',
      '--bg': 'oklch(0.985 0.004 250)',
      '--bg-rail': 'oklch(0.965 0.006 250)',
      '--surface': '#ffffff',
      '--surface-2': 'oklch(0.97 0.005 250)',
      '--surface-3': 'oklch(0.94 0.006 250)',
      '--line': 'oklch(0.88 0.01 255)',
      '--line-soft': 'oklch(0.92 0.008 255)',
      '--text': 'oklch(0.20 0.02 262)',
      '--text-2': 'oklch(0.42 0.02 262)',
      '--text-3': 'oklch(0.56 0.018 262)',
      '--accent': 'oklch(0.66 0.13 75)',
      '--accent-ink': '#ffffff',
      '--accent-soft': 'oklch(0.66 0.13 75 / 0.12)',
      '--accent-glow': '0 0 0 3px oklch(0.66 0.13 75 / 0.22)',
      '--indigo': 'oklch(0.50 0.12 275)',
      '--teal': 'oklch(0.55 0.09 195)',
      '--rose': 'oklch(0.55 0.14 10)',
      '--ok': 'oklch(0.55 0.11 155)',
      '--warn': 'oklch(0.62 0.12 70)',
      '--danger': 'oklch(0.55 0.16 25)',
      '--glass': 'oklch(1 0 0 / 0.78)',
      '--shadow-pop': '0 16px 40px oklch(0.3 0.02 262 / 0.14)',
      '--background': 'oklch(0.985 0.004 250)',
      '--foreground': 'oklch(0.20 0.02 262)',
      '--card': 'oklch(1 0 0)',
      '--card-foreground': 'oklch(0.20 0.02 262)',
      '--popover': 'oklch(1 0 0)',
      '--popover-foreground': 'oklch(0.20 0.02 262)',
      '--primary': 'oklch(0.66 0.13 75)',
      '--primary-foreground': 'oklch(0.99 0.01 85)',
      '--secondary': 'oklch(0.97 0.005 250)',
      '--secondary-foreground': 'oklch(0.42 0.02 262)',
      '--muted': 'oklch(0.97 0.005 250)',
      '--muted-foreground': 'oklch(0.56 0.018 262)',
      '--destructive': 'oklch(0.55 0.16 25)',
      '--destructive-foreground': 'oklch(0.985 0.004 250)',
      '--border': 'oklch(0.88 0.01 255)',
      '--input': 'oklch(0.88 0.01 255)',
      '--ring': 'oklch(0.66 0.13 75)',
      '--sidebar': 'oklch(0.965 0.006 250)',
      '--sidebar-foreground': 'oklch(0.20 0.02 262)',
      '--sidebar-border': 'oklch(0.92 0.008 255)'
    }
  },
  classes: {
    'auth-stage': {
      position: 'relative',
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'center',
      'justify-content': 'center',
      width: '100vw',
      height: '100dvh',
      overflow: 'hidden',
      background: 'var(--bg)',
      color: 'var(--text)'
    },
    'auth-backdrop': {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      overflow: 'hidden',
      'pointer-events': 'none',
      'z-index': '0'
    },
    'auth-layer-fill': {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%'
    },
    'auth-veil': {
      position: 'relative',
      'z-index': '1',
      display: 'flex',
      'flex-direction': 'column',
      gap: 'var(--s6)',
      width: 'min(380px, calc(100vw - 32px))',
      padding: '24px 0',
      background: 'transparent',
      border: 'none',
      'box-shadow': 'none'
    },
    'auth-veil-form': {
      display: 'flex',
      'flex-direction': 'column',
      gap: 'var(--s4)',
      width: '100%'
    },
    'auth-veil-field input': {
      height: '42px',
      background: 'color-mix(in oklch, var(--surface) 28%, transparent)',
      'border-color': 'color-mix(in oklch, var(--text) 14%, transparent)',
      'backdrop-filter': 'blur(16px) saturate(160%)',
      '-webkit-backdrop-filter': 'blur(16px) saturate(160%)'
    },
    'auth-veil-field input:focus': {
      background: 'color-mix(in oklch, var(--surface) 44%, transparent)',
      'border-color': 'color-mix(in oklch, var(--accent) 72%, transparent)'
    },
    'auth-veil-field input:-webkit-autofill': {
      '-webkit-text-fill-color': 'var(--text)',
      '-webkit-box-shadow': '0 0 0 1000px var(--surface) inset',
      'caret-color': 'var(--text)',
      transition: 'background-color 9999s ease-out 0s'
    },
    'auth-veil-submit': {
      width: '100%',
      height: '42px',
      'justify-content': 'center',
      'margin-top': 'var(--s2)'
    },
    'auth-veil-links': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'center',
      gap: 'var(--s5)',
      'padding-top': 'var(--s2)'
    },
    'auth-veil-links-spread': {
      'justify-content': 'space-between',
      width: '100%'
    },
    'auth-veil-links a:focus-visible': {
      outline: 'none',
      'border-radius': 'var(--r-ctl)',
      'box-shadow': 'var(--accent-glow)',
      padding: '2px 6px'
    },
    'console-main': {
      width: '100%',
      'max-width': '1240px',
      margin: '0 auto',
      padding: 'var(--s8) var(--s10) var(--s12)'
    },
    'console-page-stack': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '40px',
      width: '100%'
    },
    'console-page-stack .ts-page-head': {
      'align-items': 'flex-end',
      'padding-bottom': '0'
    },
    'console-page-stack .ts-page-head h1': {
      'font-size': '32px',
      'font-weight': '600',
      'letter-spacing': '-0.03em'
    },
    'console-page-stack .ts-page-head p': {
      margin: 'var(--s2) 0 0',
      'font-size': '14px',
      color: 'var(--text-2)'
    },
    'console-home-grid': {
      display: 'grid',
      'grid-template-columns': 'minmax(0, 1.6fr) minmax(300px, 1fr)',
      gap: '0',
      'align-items': 'start',
      width: '100%'
    },
    'console-section': {
      display: 'flex',
      'flex-direction': 'column',
      gap: 'var(--s4)',
      width: '100%'
    },
    'console-home-grid > :first-child': {
      'padding-right': '40px'
    },
    'console-home-grid > :last-child': {
      'padding-left': '40px',
      'border-left': '1px solid color-mix(in oklch, var(--text) 10%, transparent)'
    },
    'console-section-title': {
      margin: '0',
      'font-size': '11px',
      'font-weight': '600',
      'letter-spacing': '0.1em',
      'text-transform': 'uppercase',
      color: 'var(--text-3)'
    },
    'console-section .ts-empty': {
      padding: 'var(--s12) var(--s8)',
      gap: 'var(--s4)'
    },
    'console-empty-actions': {
      display: 'flex',
      'flex-direction': 'row',
      gap: 'var(--s3)',
      'justify-content': 'center',
      'align-items': 'center',
      'flex-wrap': 'wrap'
    },
    'console-shell-root': {
      position: 'relative',
      isolation: 'isolate',
      transition: 'grid-template-columns 220ms var(--ease-out)'
    },
    'console-shell-root[data-rail-collapsed="true"]': {
      'grid-template-columns': '0px 1fr'
    },
    'console-shell-root[data-rail-collapsed="true"] .console-rail': {
      overflow: 'hidden',
      opacity: '0',
      'border-right-width': '0',
      'pointer-events': 'none'
    },
    'console-ambient-backdrop': {
      position: 'fixed',
      inset: '0',
      'z-index': '0',
      'pointer-events': 'none',
      opacity: '0.94'
    },
    'console-rail': {
      position: 'sticky',
      'z-index': '20',
      background: 'color-mix(in oklch, var(--bg-rail) 58%, transparent)',
      'backdrop-filter': 'blur(20px) saturate(155%)',
      '-webkit-backdrop-filter': 'blur(20px) saturate(155%)',
      transition: 'opacity 180ms var(--ease-out)'
    },
    'console-body': {
      position: 'relative',
      'z-index': '10',
      background: 'transparent'
    },
    'console-header-left': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: 'var(--s3)',
      'min-width': '0'
    },
    'console-rail-toggle': {
      width: '30px',
      height: '30px',
      padding: '0',
      'justify-content': 'center',
      'border-radius': 'var(--r-ctl)',
      'font-size': '14px',
      color: 'var(--text-2)'
    },
    'console-rail-toggle:hover': {
      background: 'color-mix(in oklch, var(--text) 7%, transparent)',
      color: 'var(--text)'
    },
    'console-header': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'space-between',
      height: 'var(--header-h)',
      padding: '0 var(--s8)',
      gap: 'var(--s4)',
      'border-bottom': '1px solid var(--line-soft)',
      background: 'color-mix(in oklch, var(--bg) 78%, transparent)',
      'backdrop-filter': 'blur(18px) saturate(145%)',
      '-webkit-backdrop-filter': 'blur(18px) saturate(145%)'
    },
    'console-header-actions': {
      position: 'relative',
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: 'var(--s3)'
    },
    'console-search-bar': {
      width: '280px',
      'justify-content': 'space-between',
      background: 'color-mix(in oklch, var(--surface) 72%, transparent)',
      'backdrop-filter': 'blur(12px)'
    },
    'console-avatar-btn': {
      width: '32px',
      height: '32px',
      padding: '0',
      'border-radius': '999px',
      'justify-content': 'center',
      'font-size': '13px',
      'font-weight': '600',
      background: 'color-mix(in oklch, var(--surface-2) 86%, transparent)',
      border: '1px solid var(--line)',
      color: 'var(--text)'
    },
    'console-avatar-btn:hover': {
      'border-color': 'color-mix(in oklch, var(--accent) 55%, transparent)',
      'box-shadow': 'var(--accent-glow)'
    },
    'console-user-menu-pop': {
      position: 'absolute',
      top: 'calc(100% + 10px)',
      right: '0',
      'z-index': '50'
    },
    'console-tenant-menu-pop': {
      position: 'absolute',
      top: '142px',
      left: 'var(--s3)',
      right: 'var(--s3)',
      'z-index': '50'
    },
    'console-menu-card': {
      width: '284px',
      padding: 'var(--s2)',
      background: 'color-mix(in oklch, var(--surface) 90%, transparent)',
      'backdrop-filter': 'blur(22px) saturate(160%)',
      '-webkit-backdrop-filter': 'blur(22px) saturate(160%)',
      border: '1px solid var(--line)',
      'border-radius': 'var(--r-panel)',
      'box-shadow': 'var(--shadow-pop)',
      display: 'flex',
      'flex-direction': 'column',
      gap: '2px'
    },
    'console-tenant-menu-card': {
      width: '100%'
    },
    'console-menu-user-info': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '2px',
      padding: 'var(--s2) var(--s3)'
    },
    'console-menu-user-name': {
      'font-size': '13px',
      'font-weight': '600',
      color: 'var(--text)',
      'line-height': '1.3'
    },
    'console-menu-user-email': {
      'font-size': '12px',
      color: 'var(--text-3)',
      'line-height': '1.3'
    },
    'console-menu-row': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: 'var(--s3)',
      padding: 'var(--s2) var(--s3)',
      'font-size': '13px',
      color: 'var(--text-2)'
    },
    'console-menu-sec': {
      padding: 'var(--s2) var(--s3) var(--s1)',
      'font-size': '11px',
      'font-weight': '600',
      'letter-spacing': '0.05em',
      'text-transform': 'uppercase',
      color: 'var(--text-3)'
    },
    'console-menu-empty': {
      display: 'block',
      width: '100%',
      'font-size': '12px',
      color: 'var(--text-3)',
      'text-align': 'center',
      padding: '6px 8px 12px',
      'margin-bottom': '6px',
      'border-bottom': '1px solid var(--line-soft)'
    },
    'console-menu-item': {
      width: '100%',
      height: '34px',
      'justify-content': 'flex-start',
      padding: '0 var(--s3)',
      'font-size': '13px',
      'font-weight': '500',
      'border-radius': 'var(--r-ctl)'
    },
    'console-menu-sep': {
      margin: 'var(--s1) 0',
      background: 'var(--line-soft)'
    },
    'console-palette-wrap': {
      'min-height': '1px',
      position: 'relative',
      'z-index': '60'
    },
    'console-page-stack .ts-stats': {
      display: 'grid',
      'grid-template-columns': 'repeat(4, minmax(0, 1fr))',
      gap: '0',
      background: 'transparent',
      border: 'none',
      'border-top': '1px solid color-mix(in oklch, var(--text) 10%, transparent)',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 10%, transparent)',
      'border-radius': '0',
      'box-shadow': 'none'
    },
    'console-page-stack .ts-stat': {
      padding: '20px 24px 20px 0',
      gap: '6px',
      background: 'transparent',
      border: 'none',
      'border-radius': '0',
      'box-shadow': 'none'
    },
    'console-page-stack .ts-stat + .ts-stat': {
      'padding-left': '24px',
      'border-left': '1px solid color-mix(in oklch, var(--text) 8%, transparent)'
    },
    'console-page-stack .ts-stat-k': {
      'font-size': '11px',
      'letter-spacing': '0.06em',
      'text-transform': 'uppercase',
      color: 'var(--text-3)'
    },
    'console-page-stack .ts-stat-v': {
      'font-size': '32px',
      'font-weight': '600',
      'letter-spacing': '-0.03em'
    },
    'console-section .ts-empty': {
      border: 'none',
      'border-radius': '0',
      background: 'transparent',
      'backdrop-filter': 'none',
      'box-shadow': 'none',
      padding: '28px 0 12px',
      'justify-items': 'start',
      'text-align': 'left',
      gap: '14px'
    },
    'console-section .ts-empty h3': {
      'font-size': '20px',
      'font-weight': '600',
      'letter-spacing': '-0.02em'
    },
    'console-section .ts-empty p': {
      'font-size': '14px',
      'line-height': '1.65',
      'max-width': '440px',
      color: 'var(--text-2)'
    },
    'console-empty-actions': {
      display: 'flex',
      'flex-direction': 'row',
      gap: 'var(--s3)',
      'justify-content': 'flex-start',
      'align-items': 'center',
      'flex-wrap': 'wrap',
      'margin-top': '6px'
    },
    'console-tenant-stage': {
      display: 'grid !important',
      'grid-template-columns': 'minmax(0, 1fr) 296px',
      gap: '64px',
      'align-items': 'start',
      width: '100%',
      'padding-top': '16px'
    },
    'console-tenant-primary': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '32px',
      'min-width': '0',
      padding: '0',
      background: 'transparent'
    },
    'console-tenant-hero': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '12px',
      'max-width': '620px'
    },
    'console-eyebrow': {
      'font-size': '11px',
      'font-weight': '600',
      'letter-spacing': '0.12em',
      'text-transform': 'uppercase',
      color: 'var(--accent)'
    },
    'console-hero-title': {
      margin: '0',
      'font-size': '38px',
      'font-weight': '600',
      'line-height': '1.15',
      'letter-spacing': '-0.03em',
      color: 'var(--text)'
    },
    'console-hero-subtitle': {
      margin: '0',
      'font-size': '15px',
      'line-height': '1.6',
      color: 'var(--text-2)'
    },
    'console-hero-actions': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: '12px',
      'margin-top': '12px'
    },
    'console-hairline': {
      height: '1px',
      width: '100%',
      background: 'color-mix(in oklch, var(--text) 14%, transparent)'
    },
    'console-directory-list': {
      display: 'flex',
      'flex-direction': 'column',
      width: '100%'
    },
    'console-directory-row': {
      width: '100%',
      height: '48px',
      'justify-content': 'space-between',
      padding: '0 8px',
      'border-radius': '0',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 10%, transparent)',
      'font-size': '14px',
      'font-weight': '500',
      color: 'var(--text)'
    },
    'console-directory-row:hover': {
      background: 'color-mix(in oklch, var(--text) 6%, transparent)',
      'padding-left': '14px'
    },
    'console-editorial-empty': {
      'font-size': '14px',
      'line-height': '1.7',
      color: 'var(--text-2)',
      'max-width': '480px'
    },
    'console-telemetry-rail': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '28px',
      'padding-left': '32px',
      'border-left': '1px solid color-mix(in oklch, var(--text) 14%, transparent)',
      background: 'transparent'
    },
    'console-telemetry-ledger': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '0',
      background: 'transparent',
      border: 'none',
      'border-radius': '0',
      'box-shadow': 'none'
    },
    'console-telemetry-ledger .ts-stat': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'baseline',
      'justify-content': 'space-between',
      padding: '11px 0',
      background: 'transparent',
      border: 'none',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 10%, transparent)'
    },
    'console-telemetry-ledger .ts-stat + .ts-stat': {
      'border-left': 'none'
    },
    'console-telemetry-ledger .ts-stat-k': {
      'font-size': '13px',
      'font-weight': '500',
      color: 'var(--text-2)'
    },
    'console-telemetry-ledger .ts-stat-v': {
      'font-size': '20px',
      'font-weight': '650',
      'font-variant-numeric': 'tabular-nums',
      color: 'var(--text)'
    },
    'console-section-title': {
      margin: '0',
      'font-size': '12px',
      'font-weight': '600',
      'letter-spacing': '0.08em',
      'text-transform': 'uppercase',
      color: 'var(--text-2)'
    },
    'select-tenant-veil': {
      width: 'min(520px, calc(100vw - 32px))',
      'max-height': 'calc(100dvh - 48px)',
      gap: '16px'
    },
    'select-tenant-search': {
      'margin-bottom': '0 !important',
      width: '100%'
    },
    'select-tenant-search input': {
      height: '38px',
      'font-size': '13.5px'
    },
    'select-tenant-list': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '0',
      width: '100%',
      'max-height': 'min(340px, 46dvh)',
      'overflow-y': 'auto',
      'overscroll-behavior': 'contain',
      'scrollbar-width': 'thin',
      'border-top': '1px solid color-mix(in oklch, var(--text) 14%, transparent)',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 14%, transparent)'
    },
    'select-tenant-row': {
      width: '100%',
      'min-height': '42px',
      height: '42px',
      'flex-shrink': '0',
      padding: '0 12px',
      'justify-content': 'space-between',
      'border-radius': '0',
      'font-size': '13.5px',
      'font-weight': '500',
      color: 'var(--text)',
      background: 'transparent',
      border: 'none',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 8%, transparent)',
      transition: 'background 120ms var(--ease-out), color 120ms var(--ease-out)'
    },
    'select-tenant-row:hover': {
      background: 'color-mix(in oklch, var(--text) 8%, transparent)',
      color: 'var(--text)'
    },
    'select-tenant-row:focus-visible': {
      outline: 'none',
      background: 'color-mix(in oklch, var(--accent) 14%, transparent)',
      'box-shadow': 'inset 2px 0 0 var(--accent)'
    },
    'select-tenant-empty': {
      padding: '20px 12px',
      'text-align': 'center',
      'font-size': '13px',
      color: 'var(--text-3)'
    },
    'member-toolbar': {
      display: 'flex',
      'flex-direction': 'row',
      'flex-wrap': 'wrap',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: '12px',
      width: '100%'
    },
    'member-list': {
      display: 'flex',
      'flex-direction': 'column',
      width: '100%',
      'border-top': '1px solid color-mix(in oklch, var(--text) 14%, transparent)'
    },
    'member-row': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: '12px',
      padding: '12px 4px',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 10%, transparent)'
    },
    'member-row-summary': {
      'font-size': '14px',
      'font-weight': '500',
      color: 'var(--text)'
    },
    'member-row-actions': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: '6px'
    },
    'rail-domain-wrap': {
      padding: '10px 10px 16px',
      'border-top': '1px solid var(--line-soft)',
      'margin-top': '8px',
      flex: 'none'
    },
    'console-rail': {
      'overflow-y': 'auto',
      'justify-content': 'flex-start'
    },
    'console-rail .ts-rail': {
      position: 'static',
      height: 'auto',
      overflow: 'visible',
      'border-right': 'none',
      flex: 'none'
    },
    'console-rail .ts-tree': {
      flex: 'none',
      'padding-bottom': '8px'
    },
    'rail-domain-sec': {
      display: 'block',
      padding: '0 8px 6px',
      'font-size': '11px',
      'font-weight': '600',
      'letter-spacing': '0.06em',
      'text-transform': 'uppercase',
      color: 'var(--text-3)'
    },
    'rail-domain-item': {
      width: '100%',
      height: '32px',
      padding: '0 8px',
      'justify-content': 'flex-start',
      'font-size': '13px',
      'font-weight': '500',
      color: 'var(--text-2)',
      'border-radius': '6px'
    },
    'rail-domain-subitem': {
      width: 'calc(100% - 14px)',
      'margin-left': '14px',
      height: '28px',
      padding: '0 8px 0 12px',
      'justify-content': 'flex-start',
      'font-size': '12.5px',
      color: 'var(--text-3)',
      'border-radius': '0 6px 6px 0',
      'border-left': '1px solid var(--line-soft)'
    },
    'gov-page-stack': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '18px',
      width: '100%'
    },
    'gov-toolbar': {
      display: 'flex',
      'flex-direction': 'row',
      'flex-wrap': 'wrap',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: '12px',
      width: '100%'
    },
    'gov-controls-left': {
      display: 'flex',
      'flex-direction': 'row',
      'flex-wrap': 'wrap',
      'align-items': 'center',
      gap: '10px'
    },
    'gov-seg-compact': {
      width: 'fit-content',
      'flex-shrink': '0'
    },
    'gov-kind-strip': {
      width: 'fit-content',
      'max-width': '100%',
      'overflow-x': 'auto'
    },
    'gov-search-field': {
      width: '240px',
      'margin-bottom': '0 !important'
    },
    'gov-search-field input': {
      height: '34px',
      'font-size': '13px'
    },
    'gov-ledger': {
      display: 'flex',
      'flex-direction': 'column',
      width: '100%',
      'border-top': '1px solid color-mix(in oklch, var(--text) 14%, transparent)'
    },
    'gov-ledger-row': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: '16px',
      padding: '13px 6px',
      'border-bottom': '1px solid color-mix(in oklch, var(--text) 10%, transparent)',
      transition: 'background 120ms var(--ease-out)'
    },
    'gov-ledger-row:hover': {
      background: 'color-mix(in oklch, var(--text) 4%, transparent)'
    },
    'gov-ledger-main': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '2px',
      'min-width': '0'
    },
    'gov-ledger-name': {
      'font-size': '14px',
      'font-weight': '550',
      color: 'var(--text)'
    },
    'gov-ledger-id': {
      'font-family': 'var(--mono)',
      'font-size': '11.5px',
      color: 'var(--text-3)'
    },
    'gov-ledger-meta': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: '14px',
      'flex-shrink': '0'
    },
    'gov-kind-badge': {
      padding: '2px 8px',
      'border-radius': '999px',
      'font-size': '11.5px',
      'font-weight': '500',
      color: 'var(--text-2)',
      background: 'color-mix(in oklch, var(--text) 7%, transparent)',
      border: '1px solid color-mix(in oklch, var(--text) 12%, transparent)'
    },
    'gov-provenance-text': {
      'font-size': '12.5px',
      color: 'var(--text-2)'
    },
    'gov-version-text': {
      'font-family': 'var(--mono)',
      'font-size': '12px',
      'font-variant-numeric': 'tabular-nums',
      color: 'var(--text-3)',
      'min-width': '48px',
      'text-align': 'right'
    },
    'gov-row-actions': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'center',
      gap: '4px',
      'margin-left': '8px'
    },
    'ts-table': {
      background: 'color-mix(in oklch, var(--surface) 62%, transparent)',
      'backdrop-filter': 'blur(12px)',
      '-webkit-backdrop-filter': 'blur(12px)'
    },
    'ts-dialog': {
      'max-height': 'calc(100vh - 48px)',
      'overflow-y': 'auto',
      width: 'min(640px, calc(100vw - 32px))'
    },
    'console-code-textarea': {
      width: '100%',
      'min-height': '150px',
      padding: '10px 12px',
      'font-family': 'var(--mono)',
      'font-size': '12.5px',
      'line-height': '1.5',
      resize: 'vertical',
      'tab-size': '2'
    },
    'manifest-preview-code': {
      display: 'block',
      width: '100%',
      'max-height': '160px',
      'overflow-y': 'auto',
      padding: '10px 12px',
      'border-radius': '8px',
      border: '1px solid var(--line)',
      background: 'var(--bg-rail)',
      'font-family': 'var(--mono)',
      'font-size': '11.5px',
      'line-height': '1.45',
      'white-space': 'pre-wrap',
      'word-break': 'break-word',
      color: 'var(--text-2)'
    },
    'console-section .ts-panel': {
      border: 'none',
      'border-radius': '0',
      background: 'transparent',
      padding: '0',
      'box-shadow': 'none'
    },
    'console-section .ts-timeline': {
      padding: '4px 0',
      border: 'none',
      'border-radius': '0',
      background: 'transparent',
      'backdrop-filter': 'none',
      'box-shadow': 'none'
    },
    'v2-rail-up': {
      display: 'block',
      margin: '0 12px 6px',
      padding: '4px 8px',
      'font-size': '12px',
      color: 'var(--text-3)',
      'text-align': 'left',
      width: 'calc(100% - 24px)'
    },
    'v2-scope-lvl': {
      display: 'block',
      padding: '0 16px 4px',
      'font-size': '11px',
      'letter-spacing': '0.04em',
      'text-transform': 'uppercase',
      color: 'var(--accent)',
      'font-weight': '600'
    },
    'v2-rail-sec': {
      display: 'block',
      padding: '14px 16px 6px',
      'font-size': '11px',
      'letter-spacing': '0.04em',
      'text-transform': 'uppercase',
      color: 'var(--text-3)'
    },
    'v2-rail-nav-btn': {
      width: '100%',
      'justify-content': 'flex-start',
      height: '30px',
      padding: '0 12px',
      'font-size': '13px',
      color: 'var(--text-2)'
    },
    'v2-pgrid': {
      display: 'grid !important',
      'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
      gap: '16px'
    },
    'v2-pcard': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '10px',
      padding: '16px',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)'
    },
    'v2-pcard-mini': {
      height: '84px',
      'border-radius': '8px',
      border: '1px solid var(--line-soft)',
      background: 'radial-gradient(70% 70% at 50% 50%, var(--surface-2), var(--bg))'
    },
    'v2-steps': {
      display: 'flex',
      'align-items': 'center',
      gap: '8px',
      padding: '0 0 12px',
      'border-bottom': '1px solid var(--line-soft)'
    },
    'v2-map-3col': {
      display: 'grid !important',
      'grid-template-columns': '200px minmax(0, 1fr) 320px',
      gap: '12px',
      'align-items': 'start',
      width: '100%',
      'max-width': '100%',
      'min-width': '0',
      'box-sizing': 'border-box',
      'overflow-x': 'hidden'
    },
    'v2-map-3col > *': {
      'min-width': '0',
      'max-width': '100%',
      overflow: 'hidden',
      'box-sizing': 'border-box'
    },
    'v2-map-3col canvas': {
      'max-width': '100%'
    },
    'v2-map-kinds': {
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      padding: '12px 10px',
      'min-width': '0',
      'max-width': '100%',
      overflow: 'hidden'
    },
    'v2-theme-prev': {
      display: 'grid',
      'grid-template-columns': '1fr 1fr',
      gap: '10px'
    },
    'v2-theme-pv-dark': {
      'border-radius': '8px',
      padding: '12px',
      border: '1px solid var(--line-soft)',
      background: 'oklch(0.205 0.02 262)',
      color: 'oklch(0.95 0.008 85)'
    },
    'v2-theme-pv-light': {
      'border-radius': '8px',
      padding: '12px',
      border: '1px solid var(--line-soft)',
      background: '#ffffff',
      color: 'oklch(0.2 0.02 262)'
    },
    'ts-seg-ctl button': {
      height: '30px',
      'min-height': '30px'
    },
    'v2-map-3col button': {
      'min-height': '30px'
    }
  }
})
