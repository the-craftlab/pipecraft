/**
 * mergeQueue + autoPromote (#693): a merge queue rule belongs to a ruleset that requires pull
 * requests, so the promote job must not push the final branch. With `mergeQueue: true` and
 * `autoPromote` on, an unset `promoteVia` resolves to `pull-request`; an explicit `push`
 * still pushes, and `mergeStrategy: fast-forward` fails `generate` because GitHub's merge
 * queue has no fast-forward method.
 *
 * Every case shells out to `generate` and reads the promote step of the generated
 * `pipeline.yml`. The regenerate case runs `generate` again on the same workspace, because
 * `pipeline.yml` is rewritten from config and a first-run-only check would miss a value
 * that fails to track the key.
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

describe('mergeQueue promoteVia default', () => {
  let workspace: string
  let cleanup: () => void

  beforeEach(() => {
    ;[workspace, cleanup] = createWorkspaceWithCleanup('merge-queue-promote-via')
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

  it('passes promoteVia: pull-request when mergeQueue and autoPromote: true are set and promoteVia is not', async () => {
    await inWorkspace(workspace, () => {
      run({ mergeQueue: true, autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBe('pull-request')
    })
  })

  it('passes promoteVia: pull-request for a per-target autoPromote map with a true entry', async () => {
    await inWorkspace(workspace, () => {
      run({ mergeQueue: true, autoPromote: { main: true }, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBe('pull-request')
    })
  })

  it('keeps an explicit promoteVia: push pushing', async () => {
    await inWorkspace(workspace, () => {
      run({ mergeQueue: true, autoPromote: true, mergeStrategy: 'merge', promoteVia: 'push' })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })

  it('keeps an explicit promoteVia: push with mergeStrategy fast-forward', async () => {
    await inWorkspace(workspace, () => {
      run({
        mergeQueue: true,
        autoPromote: true,
        mergeStrategy: 'fast-forward',
        promoteVia: 'push'
      })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })

  it('fails generate naming mergeQueue and mergeStrategy when the queue meets fast-forward', async () => {
    await inWorkspace(workspace, () => {
      let stderr = ''
      let threw = false
      try {
        run({ mergeQueue: true, autoPromote: true, mergeStrategy: 'fast-forward' })
      } catch (e: any) {
        threw = true
        stderr = `${e.stderr ?? ''}${e.stdout ?? ''}`
      }
      expect(threw).toBe(true)
      expect(stderr).toContain('mergeQueue')
      expect(stderr).toContain('mergeStrategy')
    })
  })

  it('leaves autoPromote: false output unchanged, with fast-forward allowed', async () => {
    await inWorkspace(workspace, () => {
      run({ mergeQueue: true, autoPromote: false, mergeStrategy: 'fast-forward' })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })

  it('leaves a config without mergeQueue pushing', async () => {
    await inWorkspace(workspace, () => {
      run({ autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })

  it('tracks mergeQueue across regenerates', async () => {
    await inWorkspace(workspace, () => {
      run({ autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBeUndefined()

      run({ mergeQueue: true, autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBe('pull-request')

      run({ autoPromote: true, mergeStrategy: 'merge' })
      expect(promoteWith().promoteVia).toBeUndefined()
    })
  })
})
