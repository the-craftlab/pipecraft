/**
 * promoteVia: 'pull-request' (#685)
 *
 * `autoPromote: true` used to land the promotion with `git push origin $TARGET`. A branch
 * whose ruleset requires pull requests can refuse that push, and GitHub can refuse the
 * built-in Actions app as a bypass actor. `promoteVia: 'pull-request'` merges the
 * promotion PR through GitHub's merge API instead, and runs no push to the target.
 */
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { promoteBranchActionTemplate } from '../../src/templates/actions/promote-branch.yml.tpl.js'
import { createTagPromoteReleaseOperations } from '../../src/templates/workflows/shared/operations-tag-promote.js'

interface Step {
  id?: string
  name?: string
  if?: string
  run?: string
}

const action = parse(promoteBranchActionTemplate({})) as {
  inputs: Record<string, { default?: string }>
  runs: { steps: Step[] }
}

const steps = action.runs.steps
const byId = (id: string) => steps.find(s => s.id === id)

/** Steps that run when autoPromote is 'true' and promoteVia is 'pull-request'. */
const prStepsFor = () =>
  steps.filter(s => {
    const cond = s.if ?? ''
    // A step without a promoteVia clause runs on both paths.
    if (!cond.includes('inputs.promoteVia')) return cond.includes("inputs.autoPromote == 'true'")
    return (
      cond.includes("inputs.autoPromote == 'true'") &&
      cond.includes("inputs.promoteVia == 'pull-request'")
    )
  })

describe('promote-branch promoteVia input', () => {
  it("defaults to 'push' so existing pipelines keep the direct push", () => {
    expect(action.inputs.promoteVia).toBeDefined()
    expect(action.inputs.promoteVia.default).toBe('push')
  })

  it("merges the promotion PR with gh and runs no git push to the target when promoteVia is 'pull-request'", () => {
    const merge = byId('pr-merge')
    expect(merge).toBeDefined()
    expect(merge?.if).toContain("inputs.promoteVia == 'pull-request'")
    expect(merge?.run).toMatch(/gh pr merge "\$PR_NUMBER" --merge/)

    // No step that runs on the pull-request path pushes to the target branch.
    // Pushes of the temp branch (create, delete) stay; none may name the target.
    let pushCount = 0
    for (const step of prStepsFor()) {
      const pushes = (step.run ?? '').match(/git push [^\n]*/g) ?? []
      for (const push of pushes) {
        pushCount++
        expect(push, `step "${step.name}"`).not.toMatch(/\$TARGET/)
        expect(push, `step "${step.name}"`).toMatch(/\$TEMP_BRANCH/)
      }
    }
    expect(pushCount).toBeGreaterThan(0)
  })

  it("keeps the direct push step for promoteVia: 'push' only", () => {
    const direct = byId('fast-forward')
    expect(direct?.run).toMatch(/git push origin \$TARGET/)
    expect(direct?.if).toContain("inputs.promoteVia != 'pull-request'")
  })

  it('passes the merge SHA and before SHA from whichever step ran to the pipeline dispatch', () => {
    const trigger = steps.find(s => s.name?.startsWith('Trigger Pipeline Workflow'))
    expect(trigger).toBeDefined()
    expect(promoteBranchActionTemplate({})).toMatch(
      /steps\.fast-forward\.outputs\.beforeSha \|\| steps\.pr-merge\.outputs\.beforeSha/
    )
  })
})

describe('pipeline promote job wiring', () => {
  const promoteJob = (ctx: Parameters<typeof createTagPromoteReleaseOperations>[0]) => {
    const ops = createTagPromoteReleaseOperations(ctx)
    const op = ops.find(o => o.path === 'jobs.promote')
    return String(op?.value)
  }

  it('passes promoteVia: pull-request to the action', () => {
    const out = promoteJob({
      branchFlow: ['develop', 'main'],
      autoPromote: true,
      mergeStrategy: 'merge',
      promoteVia: 'pull-request'
    })
    expect(out).toContain('"promoteVia":"pull-request"')
  })

  it('emits no promoteVia input when the key is unset or push', () => {
    expect(promoteJob({ branchFlow: ['develop', 'main'], autoPromote: true })).not.toContain(
      'promoteVia'
    )
    expect(
      promoteJob({ branchFlow: ['develop', 'main'], autoPromote: true, promoteVia: 'push' })
    ).not.toContain('promoteVia')
  })
})
