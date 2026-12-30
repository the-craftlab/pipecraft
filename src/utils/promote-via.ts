/**
 * How `autoPromote: true` lands a promotion, resolved from config (#693).
 *
 * A merge queue rule belongs to a ruleset that requires pull requests, so with
 * `mergeQueue: true` an unset `promoteVia` resolves to `pull-request`. An explicit
 * `promoteVia` (either value) always wins.
 */
import type { PipecraftConfig } from '../types/index.js'

type PromoteViaConfig = Pick<
  PipecraftConfig,
  'autoPromote' | 'branchFlow' | 'mergeQueue' | 'promoteVia'
>

/**
 * True when at least one hop of the branch flow auto-promotes. Mirrors
 * `buildAutoPromoteExpression` in `operations-tag-promote.ts`: a bare `true` enables every
 * hop, a map is read per target branch, and a single-branch flow has no hop.
 */
export function hasAutoPromoteHop(
  config: Pick<PipecraftConfig, 'autoPromote' | 'branchFlow'>
): boolean {
  const { autoPromote, branchFlow } = config
  if (!autoPromote) return false
  if (Array.isArray(branchFlow) && branchFlow.length <= 1) return false
  if (autoPromote === true) return true
  const targets = Array.isArray(branchFlow) ? branchFlow.slice(1) : Object.keys(autoPromote)
  return targets.some(target => autoPromote[target] === true)
}

/**
 * The `promoteVia` the generated promote job uses: the explicit key when set, otherwise
 * `pull-request` for a merge-queue repo that auto-promotes, otherwise `undefined` (the
 * action's `push` default).
 */
export function resolvePromoteVia(config: PromoteViaConfig): 'push' | 'pull-request' | undefined {
  if (config.promoteVia !== undefined) return config.promoteVia
  if (config.mergeQueue === true && hasAutoPromoteHop(config)) return 'pull-request'
  return undefined
}
