/**
 * Docs must describe the direct push `autoPromote: true` makes (#672)
 *
 * The promote action fast-forwards (or merges) the target branch locally and runs
 * `git push`. The docs said the promotion PR was "automatically merged after checks pass"
 * and that branch protection set up by Pipecraft prevented direct pushes. A repo with a
 * pull-request ruleset on the final branch would trust that and get a rejected push after
 * `tag` had already succeeded.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')

/** Markdown with its hard wraps collapsed, so a sentence can be matched across lines. */
const read = (...path: string[]): string =>
  readFileSync(join(ROOT, ...path), 'utf-8').replace(/\s+/g, ' ')

describe('autoPromote: true is documented as a direct push', () => {
  it('the generated promote action still pushes the target branch itself', () => {
    // If this stops being true, the sentences below have to change with it.
    const action = read('actions', 'promote-branch', 'action.yml')
    expect(action).toContain('git push origin $TARGET')
  })

  describe.each([
    ['docs/docs/flows/trunk-flow.md', read('docs', 'docs', 'flows', 'trunk-flow.md')],
    ['docs/docs/security.md', read('docs', 'docs', 'security.md')]
  ])('%s', (_name, doc) => {
    it('says the final branch is pushed directly', () => {
      expect(doc).toMatch(/`autoPromote: true`[^.]*final branch[^.]*pushes[^.]*directly/)
    })

    it('says a pull-request ruleset must let the GitHub Actions app bypass it', () => {
      expect(doc).toContain(
        'A pull-request ruleset on that branch must let the GitHub Actions app bypass it'
      )
    })

    it('warns that GitHub can refuse that bypass actor, and names the way out', () => {
      expect(doc).toContain('HTTP 422')
      expect(doc).toMatch(/set `autoPromote` to `false` for that branch/)
    })
  })

  it('no longer claims the promotion PR is merged once its checks pass', () => {
    expect(read('docs', 'docs', 'flows', 'trunk-flow.md')).not.toContain(
      'automatically merged after checks pass'
    )
  })

  it('no longer claims Pipecraft sets up protection that prevents direct pushes', () => {
    expect(read('docs', 'docs', 'security.md')).not.toContain('These rules prevent direct pushes')
  })
})
