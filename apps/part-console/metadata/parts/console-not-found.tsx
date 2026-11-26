/** Styled localized Not-Found view (`console-not-found`) with a primary action leading back home. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { navigateTo, readLastTenant } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleNotFound`. */
type IConsoleNotFoundProps = {
  readonly tenant?: string
  readonly locale?: string
} & IRootProps

export default definePart({
  component: 'ConsoleNotFound',
  props: {
    tenant: 'string',
    locale: 'string'
  },
  events: []
})

/** Styled 404 screen with localized heading, explanation, and primary home link. */
export function ConsoleNotFound(props: IConsoleNotFoundProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tenant from store or persisted last signed-in tenant. */
  const resolvedTenant = props.tenant || readLastTenant()
  /** Home destination (active tenant if signed in, else login). */
  const homePath = resolvedTenant ? `/t/${encodeURIComponent(resolvedTenant)}` : '/login'

  return (
    <section
      {...(props.attrs as object)}
      style={{ maxWidth: '480px', margin: '48px auto', ...props.style }}
      className="ts-card"
      data-testid="console-not-found"
    >
      <div
        className="t-mono t-tabular"
        style={{ fontSize: '12px', color: 'var(--muted-foreground)' }}
      >
        404
      </div>
      <h1 style={{ margin: '6px 0 8px', fontSize: '20px', fontWeight: 600 }}>
        {tConsole(locale, 'notFound.title')}
      </h1>
      <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--muted-foreground)' }}>
        {tConsole(locale, 'notFound.description')}
      </p>
      <button
        type="button"
        className="ts-btn ts-btn-primary"
        data-variant="default"
        onClick={() => navigateTo(homePath)}
      >
        {tConsole(locale, 'notFound.homeBtn')}
      </button>
    </section>
  )
}
