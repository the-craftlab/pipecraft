/**
 * promoteVia (#685): `autoPromote: true` pushes the target branch directly, which a ruleset
 * requiring pull requests can refuse. `promoteVia: 'pull-request'` makes the generated
 * `promote-branch` action merge the promotion PR through GitHub instead.
 *
 * Runs `generate` twice in one workspace (key off, then on, then off again) because the
 * action and `pipeline.yml` are rewritten from config and a first-run-only check would
 * miss a value that fails to track the key.
 */
import { execSync } from 'child_process'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse as parseYAML } from 'yaml'
import { createWorkspaceWithCleanup, inWorkspace } from '../helpers/workspace.js'

const cliPath = join(__dirname, '..', '..', 'dist', 'cli', 'index.js')

const base = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'examples', 'minimal', '.pipecraftrc.json'), 'utf-8')
)

describe('promoteVia', () => {
  let workspace: string
  let cleanup: () => void

  beforeEach(() => {
    ;[workspace, cleanup] = createWorkspaceWithCleanup('promote-via')
    execSync('git init', { cwd: workspace, stdio: 'pipe' })
  })
  afterEach(() => cleanup())

  const run = (overrides: Record<string, unknown>) => {
    writeFileSync(
      join(workspace, '.pipecraftrc'),
      JSON.stringify({ ...base, ...overrides }, null, 2)
    )
    return execSync(`node "${cliPath}" generate --skip-checks --force`, {
      cwd: workspace,
      stdio: 'pipe',
      timeout: 20000,
      env: { ...process.env, CI: 'true' }
    })
  }

  const promoteWith = (): Record<string, string> => {
    const doc = parseYAML(readFileSync(join(workspace, '.github/workflows/pipeline.yml'), 'utf-8'))
    return doc.jobs.promote.steps.find((s: any) => s.with?.targetBranch).with
  }

  const actionSteps = (): any[] =>
    parseYAML(readFileSync(join(workspace, '.github/actions/promote-branch/action.yml'), 'utf-8'))
      .runs.steps

  it('passes promoteVia through pipeline.yml and tracks the key across regenerates', async () => {
    await inWorkspace(workspace, () => {
      run({ autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBeUndefined()

      run({ autoPromote: true, mergeStrategy: 'merge', promoteVia: 'pull-request' })
      expect(promoteWith().promoteVia).toBe('pull-request')

      run({ autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })

  it('generates an action whose pull-request path merges through gh and never pushes the target', async () => {
    await inWorkspace(workspace, () => {
      run({ autoPromote: true, mergeStrategy: 'merge', promoteVia: 'pull-request' })

      const merge = actionSteps().find(s => s.id === 'pr-merge')
      expect(merge.run).toContain('gh pr merge "$PR_NUMBER" --merge')
      expect(merge.run).not.toMatch(/git push/)
    })
  })

  it('rejects promoteVia pull-request with mergeStrategy fast-forward, naming both keys', async () => {
    await inWorkspace(workspace, () => {
      let stderr = ''
      try {
        run({ autoPromote: true, mergeStrategy: 'fast-forward', promoteVia: 'pull-request' })
      } catch (e: any) {
        stderr = `${e.stderr ?? ''}${e.stdout ?? ''}`
      }
      expect(stderr).toContain('promoteVia')
      expect(stderr).toContain('mergeStrategy')
    })
  })
})
