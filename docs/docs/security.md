# Security

PipeCraft generates workflows that run in your CI/CD environment with access to your code and secrets. Understanding the security implications will help you use it safely.

## Protecting your GitHub token

When you run `pipecraft setup`, you need to provide a GitHub personal access token. This token has powerful permissions - it can modify your repository settings, create branches, and update workflows. Keeping it secure is critical.

Always store your token in an environment variable, never in a file:

```bash
export GITHUB_TOKEN=ghp_xxxxxxxxxxxxx
pipecraft setup
```

Never commit tokens to your repository. It's tempting to add them to a `.env` file for convenience, but this is dangerous. Even if you think you'll remember to add `.env` to `.gitignore`, it's easy to make a mistake. Use environment variables exclusively.

Your GitHub token needs two permissions: `repo` (full repository access) and `workflow` (ability to update GitHub Actions). When creating a personal access token in GitHub's settings, select only these scopes. Limiting permissions reduces risk if the token is ever compromised.

## Managing secrets in workflows

PipeCraft generates workflows that may need access to secrets - API keys, database credentials, deployment tokens, and so on. GitHub provides a secure way to store these through repository secrets.

Store secrets in your repository settings (Settings → Secrets and variables → Actions), then reference them in your workflow customizations:

```yaml
deploy-api:
  steps:
    - name: Deploy to production
      env:
        DATABASE_URL: ${{ secrets.DATABASE_URL }}
        API_KEY: ${{ secrets.API_KEY }}
      run: npm run deploy
```

Never hardcode secrets directly in workflow files. Even if the repository is private, this is a dangerous practice. Secrets in files can be accidentally exposed through screenshots, logs, or if the repository visibility changes.

## Branch protection

The `pipecraft setup-github` command offers to add branch protection to auto-promoted branches that have none. With the boolean form of `autoPromote`, it covers only the branches between the first and the last. The protection it adds blocks force pushes and branch deletion. It does not require a pull request, so a direct push stays possible.

On a branch a person promotes into, require a pull request yourself. Without that rule, someone could bypass testing by pushing directly to the main branch.

### Auto-promoted branches take a direct push

With `autoPromote: true` on a branch, the final branch included, the promote job pushes
that branch directly with `git push`, using the workflow's `GITHUB_TOKEN`. A pull-request
ruleset on that branch must let the GitHub Actions app bypass it. Without the bypass, the
promote job fails with the version tag already created, and the promotion PR stays open.

GitHub can refuse that bypass actor. A request to add the built-in Actions app
(integration `15368`) to a ruleset can fail with `HTTP 422: Actor GitHub Actions
integration must be part of the ruleset source or owner organization`. If you cannot grant
the bypass, set `autoPromote` to `false` for that branch and merge the promotion PR
yourself.

### Manual settings

For a branch where a person merges the promotion PR, the key settings are:

- Require status checks to pass before merging
- Require pull request reviews before merging
- Restrict who can push to protected branches

On an auto-promoted branch, requiring a pull request or restricting pushes rejects the
promote job's push unless the GitHub Actions app is allowed through.

## Only merged pull requests promote

Branch protection can be configured away, and the initial branch often is not protected at
all. So `tag` and `promote` carry their own condition:

```yaml
github.event.head_commit.committer.email == 'noreply@github.com' ||
github.event_name == 'workflow_dispatch'
```

GitHub creates the commit when a pull request is merged, and stamps it with
`noreply@github.com`. A fast-forward promotion preserves that committer, so the marker
survives the whole branch flow. A commit you push by hand keeps your own address, so it
does not tag and does not promote.

This stops a hotfix typed on the wrong branch from cutting a release.

What still happens on a direct push: change detection runs, your domain jobs run, and
`version` reports the version it would have used. Only tagging and promotion are held back.

To promote a hand-pushed commit deliberately, run the workflow from the Actions tab. The
`workflow_dispatch` half of the condition exists for exactly that.

If your CI pushes to the initial branch under its own identity rather than through a pull
request, those pushes will stop promoting. Trigger the workflow explicitly instead.

### Letting direct pushes promote

Set `"promoteDirectPushes": true` in `.pipecraftrc` when commits land on the initial
branch under their own author's address and should still release. A CMS that commits
straight to `develop` is an example. The key removes the `noreply@github.com` clause from
the `tag` and `promote` conditions, so a push promotes once the tests and the gate job
pass. Every other clause stays, and `workflow_dispatch` keeps working. The key also
removes the guard against a hotfix typed on the wrong branch, so a wrong-branch push
cuts a release. Turning the key on also strips the clause from an existing `tag.if` on the next `generate`. It defaults to `false`, and the generated workflow is unchanged until you
set it.

## Keeping things secure

A few simple practices will keep your PipeCraft setup secure:

**Rotate your GitHub token periodically.** If you created a token six months ago and it's still in use, generate a new one and revoke the old one. This limits the damage if a token is ever compromised.

**Review generated workflows before committing them.** While PipeCraft is designed to generate safe workflows, you should understand what's being created. Look through the workflow files and make sure they make sense for your project.

**Use minimal token permissions.** Don't give your GitHub token more access than it needs. Stick to `repo` and `workflow` scopes.

**Enable branch protection on all important branches.** Your main and staging branches should always be protected. Development branches can be more permissive.

## Reporting security issues

If you discover a security vulnerability in PipeCraft itself, please report it responsibly. Don't open a public GitHub issue. Instead, contact the maintainers directly so the issue can be fixed before it's disclosed publicly.

Email: [Security contact to be added]
