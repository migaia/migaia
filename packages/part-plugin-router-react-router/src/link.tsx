/**
 * React Router v8 Link adapter component (`plugins/router-react-router/link.tsx`). Implements
 * `IRouterBridge['Link']` on top of real `react-router` `<Link />`.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { IRouterLinkProps } from '@migaia/part-plugin-router/runtime'

/** Native `react-router` Link component wired into `IRouterBridge`. */
export function ReactRouterAdapterLink(props: IRouterLinkProps): ReactNode {
  /** Optional explicit `data-testid` attribute forwarded when `testId` is provided. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Link
      {...(props.attrs as object)}
      {...testAttr}
      to={props.to}
      replace={props.replace}
      className={props.className}
      style={props.style}
      onClick={props.onPress}
      onPointerEnter={props.onPointerEnter}
      onFocus={props.onFocus}
    >
      {props.children ?? props.label ?? props.to}
    </Link>
  )
}
