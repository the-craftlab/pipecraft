/**
 * mergeQueue on the auxiliary workflows: a queue ruleset that requires `Validate PR title` or
 * `check-pr-target` waits for that status on the `gh-readonly-queue/*` branch. Without a
 * `merge_group` trigger the status never starts and every queue entry stalls.
 *
 * A merge_group run has no pull request: `github.event.pull_request` is absent, and
 * `github.head_ref` and `github.base_ref` are empty. The PR was already checked before it
 * entered the queue, so the queue run only has to report success.
 */
import { execFileSync, execSync } from 'child_process'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse as parseYAML } from 'yaml'
import { createWorkspaceWithCleanup, inWorkspace } from '../helpers/workspace.js'

const cliPath = join(__dirname, '..', '..', 'dist', 'cli', 'index.js')

const example = (flavor: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(join(__dirname, '..', '..', 'examples', flavor, '.pipecraftrc.json'), 'utf-8')
  )

/**
 * Evaluate a step or job `if` the way a merge_group run would. Covers only the expression
 * forms these two workflows use; anything else throws on the unknown identifier.
 */
const holdsOnQueueRun = (condition: unknown): boolean => {
  if (condition === undefined) return true
  const source = String(condition)
    .replace(/^\$\{\{|\}\}$/g, '')
    .replace(/github\.event_name/g, "'merge_group'")
    .replace(/github\.(base_ref|head_ref)/g, "''")
    .replace(/steps\.[\w.]+/g, "''")
  return Boolean(
    new Function('always', 'startsWith', `return (${source})`)(
      () => true,
      (value: string, prefix: string) => value.startsWith(prefix)
    )
  )
}

const AUX = [
  { file: 'enforce-pr-target.yml', jobId: 'check-pr-target', status: 'check-pr-target' },
  { file: 'pr-title-check.yml', jobId: 'main', status: 'Validate PR title' }
]

describe('mergeQueue auxiliary workflows', () => {
  let workspace: string
  let cleanup: () => void

  beforeEach(() => {
    ;[workspace, cleanup] = createWorkspaceWithCleanup('merge-queue-aux')
  })
  afterEach(() => cleanup())

  const generate = (config: Record<string, unknown>, file: string): string => {
    execSync('git init', { cwd: workspace, stdio: 'pipe' })
    writeFileSync(join(workspace, '.pipecraftrc'), JSON.stringify(config, null, 2))
    execSync(`node "${cliPath}" generate --skip-checks`, {
      cwd: workspace,
      stdio: 'pipe',
      timeout: 20000,
      env: { ...process.env, CI: 'true' }
    })
    return readFileSync(join(workspace, '.github/workflows', file), 'utf-8')
  }

  // `library` is the single-branch flow, which renders enforce-pr-target from its own template.
  describe.each(['minimal', 'library'])('%s flow', flavor => {
    it.each(AUX)('$file reports $status on a merge_group run', async ({ file, jobId, status }) => {
      await inWorkspace(workspace, () => {
        const doc = parseYAML(
          generate({ ...example(flavor), mergeStrategy: 'merge', mergeQueue: true }, file)
        )

        expect(doc.on.merge_group.types).toEqual(['checks_requested'])

        const job = doc.jobs[jobId]
        // The status name a ruleset requires is the job name, or the job id without one.
        expect(job.name ?? jobId).toBe(status)
        expect(holdsOnQueueRun(job.if), 'a skipped job is not a reported success').toBe(true)

        const running = job.steps.filter((step: any) => holdsOnQueueRun(step.if))
        expect(running.length).toBeGreaterThan(0)
        for (const step of running) {
          // Third-party actions read the pull request payload, which a queue run lacks.
          expect(step.uses).toBeUndefined()
          expect(JSON.stringify(step)).not.toContain('github.event.pull_request')
          execFileSync('bash', ['-eo', 'pipefail', '-c', step.run], { stdio: 'pipe' })
        }
      })
    })
  })

  it.each(AUX)('$file drops the trigger once the key is removed', async ({ file }) => {
    await inWorkspace(workspace, () => {
      const plain = generate(example('minimal'), file)
      expect(plain).not.toContain('merge_group')

      expect(
        generate({ ...example('minimal'), mergeStrategy: 'merge', mergeQueue: true }, file)
      ).toContain('merge_group')

      expect(generate(example('minimal'), file)).toBe(plain)
    })
  })
})
