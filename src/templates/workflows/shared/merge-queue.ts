/**
 * `mergeQueue` pieces shared by the fully-generated auxiliary workflows.
 *
 * A queue ruleset that requires one of their statuses waits for it on the
 * `gh-readonly-queue/*` branch, so each workflow needs a `merge_group` trigger. A queue run
 * has no pull request to check: the pull request was checked before it entered the queue.
 *
 * @module templates/workflows/shared/merge-queue
 */

/** Appended inside an `on:` block, after the pull request trigger. */
export const MERGE_GROUP_TRIGGER = `
  merge_group:
    types: [checks_requested]`

/** The one step that runs on a queue run, so the job's success says why it passed. */
export const CONFIRM_QUEUE_RUN_STEP = `      - name: Confirm merge queue run
        if: github.event_name == 'merge_group'
        run: |
          echo "✅ Merge queue run: the pull request was checked before it entered the queue"`
