/**
 * Application error code contract checker (`framework/check-errors.ts`, D12 / core R14): Enforces:
 *
 * 1. `DUPLICATE_ERROR_CODE` — no two `errors/*.ts` units declare the same error code;
 * 2. `UNKNOWN_ERROR_CODE` — every code in `effect.raises` and event-chain `catch: [{ code }]` exists;
 * 3. `UNDECLARED_ERROR_RAISE` — every `raise('CODE')` / `ctx.raise('CODE')` in an effect AST is known
 *    AND listed in that effect's `config.raises`.
 */
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import {
  chainOf,
  unitKey,
  type IPage,
  type IPageNode,
  type IProject,
  type IStep,
  type IUnit
} from './scan.ts'
import { hostErrorText } from './text.ts'

/** Index entry recording the owning `errors/<id>.ts` unit for one declared error code. */
export type IErrorCodeOwner = {
  readonly unitId: string
  readonly path: string
  readonly source: string
}

/** Unwraps `as`, `satisfies`, non-null assertions, and parentheses around an AST expression. */
function unwrapAstExpr(node: any): any {
  /** Active AST traversal cursor. */
  let cur = node
  while (
    cur?.type === 'TSAsExpression' ||
    cur?.type === 'TSSatisfiesExpression' ||
    cur?.type === 'TSNonNullExpression' ||
    cur?.type === 'ParenthesizedExpression'
  ) {
    cur = cur.expression
  }
  return cur
}

/** Extracts a static string value from a Literal or zero-expression TemplateLiteral AST node. */
function extractStringLiteral(node: any): string | undefined {
  /** Unwrapped argument expression. */
  const expr = unwrapAstExpr(node)
  if (expr?.type === 'Literal' && typeof expr.value === 'string') return expr.value
  if (expr?.type === 'TemplateLiteral' && (expr.expressions?.length ?? 0) === 0) {
    return expr.quasis?.[0]?.value?.cooked
  }
  return undefined
}

/** True when a CallExpression callee invokes `raise(...)`, `raise_<id>(...)`, or `<obj>.raise(...)`. */
function isErrorRaiseCallee(callee: any): boolean {
  /** Unwrapped callee expression. */
  const target = unwrapAstExpr(callee)
  if (target?.type === 'Identifier') {
    return target.name === 'raise' || target.name.startsWith('raise_')
  }
  if (target?.type === 'MemberExpression') {
    if (
      !target.computed &&
      target.property?.type === 'Identifier' &&
      target.property.name === 'raise'
    ) {
      return true
    }
    if (
      target.computed &&
      target.property?.type === 'Literal' &&
      target.property.value === 'raise'
    ) {
      return true
    }
  }
  return false
}

/**
 * Walks an AST recursively in O(N) nodes to collect string codes passed to `raise(...)` /
 * `ctx.raise(...)`.
 */
function collectRaisedCodes(node: any, out: string[]): void {
  if (node === null || typeof node !== 'object') return
  if (
    node.type === 'CallExpression' &&
    isErrorRaiseCallee(node.callee) &&
    (node.arguments?.length ?? 0) > 0
  ) {
    /** Static error code string passed as the first argument. */
    const code = extractStringLiteral(node.arguments[0])
    if (code !== undefined) out.push(code)
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'start' || key === 'end' || key === 'loc' || key === 'type') continue
    if (Array.isArray(value)) {
      for (const item of value) collectRaisedCodes(item, out)
    } else if (value && typeof value === 'object') {
      collectRaisedCodes(value, out)
    }
  }
}

/**
 * Indexes all error codes declared across `errors/*.ts` units and reports `DUPLICATE_ERROR_CODE`
 * whenever two units declare the same code.
 */
export function buildErrorCodeIndex(
  project: IProject,
  findings: IFinding[]
): ReadonlyMap<string, IErrorCodeOwner> {
  /** O(1) lookup map from error code -> owning `errors/<id>.ts` metadata. */
  const index = new Map<string, IErrorCodeOwner>()
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'errors') continue
    for (const code of Object.keys(unit.config.codes)) {
      /** Previously registered owner of `code`, if duplicated. */
      const existing = index.get(code)
      if (existing !== undefined) {
        findings.push({
          level: 'error',
          path: unit.path,
          message: `[${HostErrorCode.DUPLICATE_ERROR_CODE}] duplicate error code "${code}" (already declared in ${existing.path})`
        })
        continue
      }
      index.set(code, { unitId: unit.id, path: unit.path, source: unit.config.source })
    }
  }
  return index
}

/**
 * Validates one effect module's `config.raises` declarations and AST `raise('CODE')` /
 * `ctx.raise('CODE')` calls.
 */
export function checkEffectErrors(
  unit: IUnit,
  program: any,
  errorIndex: ReadonlyMap<string, IErrorCodeOwner>,
  findings: IFinding[]
): void {
  if (unit.config.kind !== 'effect') return
  /** Set of error codes explicitly declared on `config.raises`. */
  const declaredRaises = new Set(unit.config.raises ?? [])
  for (const code of declaredRaises) {
    if (!errorIndex.has(code)) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNKNOWN_ERROR_CODE}] effect declares unknown error code "${code}" in raises`
      })
    }
  }
  /** Static codes passed to `raise(...)` or `ctx.raise(...)` inside the effect AST. */
  const raisedCodes: string[] = []
  collectRaisedCodes(program, raisedCodes)
  /** Deduplicates repeated findings for the same code within one effect file. */
  const reported = new Set<string>()
  for (const code of raisedCodes) {
    if (reported.has(code)) continue
    if (!errorIndex.has(code)) {
      reported.add(code)
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNDECLARED_ERROR_RAISE}] raises unknown error code "${code}" (declare it in errors/*.ts and list it in effect raises)`
      })
    } else if (!declaredRaises.has(code)) {
      reported.add(code)
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNDECLARED_ERROR_RAISE}] raises error code "${code}" without listing it in effect raises`
      })
    }
  }
}

/** Recursively checks `catch: [{ code }]` clauses inside event-chain steps for unknown error codes. */
function checkStepsErrorCodes(
  pagePath: string,
  nodeId: string,
  event: string,
  steps: readonly IStep[],
  errorIndex: ReadonlyMap<string, IErrorCodeOwner>,
  findings: IFinding[]
): void {
  for (const step of steps) {
    if ('all' in step) {
      checkStepsErrorCodes(pagePath, nodeId, event, step.all, errorIndex, findings)
    }
    if ('transaction' in step) {
      checkStepsErrorCodes(pagePath, nodeId, event, step.transaction.steps, errorIndex, findings)
    }
    if (step.else !== undefined) {
      checkStepsErrorCodes(pagePath, nodeId, event, step.else, errorIndex, findings)
    }
    if (step.then !== undefined) {
      checkStepsErrorCodes(pagePath, nodeId, event, step.then, errorIndex, findings)
    }
    if (step.catch !== undefined) {
      for (const clause of step.catch) {
        if (clause.code !== undefined && !errorIndex.has(clause.code)) {
          findings.push({
            level: 'error',
            path: pagePath,
            message: `[${HostErrorCode.UNKNOWN_ERROR_CODE}] node "${nodeId}" event "${event}" catch references unknown error code "${clause.code}"`
          })
        }
        checkStepsErrorCodes(pagePath, nodeId, event, clause.steps, errorIndex, findings)
      }
    }
  }
}

/**
 * Recursively checks `transaction` steps for external `source` stores that cannot roll back (State
 * R15).
 */
function checkStepsTransactionStores(
  project: IProject,
  pagePath: string,
  nodeId: string,
  event: string,
  steps: readonly IStep[],
  findings: IFinding[]
): void {
  for (const step of steps) {
    if ('transaction' in step) {
      for (const storeId of step.transaction.stores) {
        const unit = project.units.get(unitKey('store', storeId))
        if (unit?.config.kind === 'store' && unit.config.source !== undefined) {
          findings.push({
            level: 'error',
            path: pagePath,
            message: `[${HostErrorCode.TRANSACTION_EXTERNAL_STORE}] node "${nodeId}" event "${event}": ${hostErrorText.transactionExternalStore(storeId)}`
          })
        }
      }
      checkStepsTransactionStores(
        project,
        pagePath,
        nodeId,
        event,
        step.transaction.steps,
        findings
      )
    }
    if ('all' in step) {
      checkStepsTransactionStores(project, pagePath, nodeId, event, step.all, findings)
    }
    if (step.else !== undefined) {
      checkStepsTransactionStores(project, pagePath, nodeId, event, step.else, findings)
    }
    if (step.then !== undefined) {
      checkStepsTransactionStores(project, pagePath, nodeId, event, step.then, findings)
    }
    if (step.catch !== undefined) {
      for (const clause of step.catch) {
        checkStepsTransactionStores(project, pagePath, nodeId, event, clause.steps, findings)
      }
    }
  }
}

/**
 * Walks a page tree to reject any `transaction` step referencing an external `source` store (State
 * R15).
 */
export function checkPageTransactionStores(
  project: IProject,
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    checkStepsTransactionStores(project, page.path, node.id, event, chainOf(wiring).steps, findings)
  }
  if (node.behavior?.onDismiss !== undefined) {
    checkStepsTransactionStores(
      project,
      page.path,
      node.id,
      'behavior.onDismiss',
      chainOf(node.behavior.onDismiss).steps,
      findings
    )
  }
  for (const child of node.children ?? []) {
    checkPageTransactionStores(project, page, child, findings)
  }
}

/**
 * Walks a page tree to verify every event-chain `catch: [{ code }]` references a declared error
 * code.
 */
export function checkPageChainErrors(
  page: IPage,
  node: IPageNode,
  errorIndex: ReadonlyMap<string, IErrorCodeOwner>,
  findings: IFinding[]
): void {
  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    checkStepsErrorCodes(page.path, node.id, event, chainOf(wiring).steps, errorIndex, findings)
  }
  if (node.behavior?.onDismiss !== undefined) {
    checkStepsErrorCodes(
      page.path,
      node.id,
      'behavior.onDismiss',
      chainOf(node.behavior.onDismiss).steps,
      errorIndex,
      findings
    )
  }
  for (const child of node.children ?? []) {
    checkPageChainErrors(page, child, errorIndex, findings)
  }
}
