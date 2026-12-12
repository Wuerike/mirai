import { appError } from "@mirai/contracts"
import { execFile } from 'node:child_process'
import type { Command } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { readyCheckout } from '../files/files'
import { webUrl } from '../projects/catalog'
import type { Store } from '../storage/database'
import { checkoutStatus, git } from './actions'

function gh(cwd: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    execFile(nativeTools().gh, args, { cwd, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' } }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout)
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return reject(appError('installTheGithubCliGhToSeePull'))
      const detail = String(stderr).trim().split(/\r?\n/).filter(Boolean).pop()
      reject(Object.assign(Error(detail || error.message), { stderr: String(stderr) }))
    })
  })
}

interface RawCheck { __typename?: string; name?: string; context?: string; status?: string; conclusion?: string; state?: string
  detailsUrl?: string; targetUrl?: string; startedAt?: string; completedAt?: string }
interface RawUser { login?: string; type?: string }
interface RawComment { user?: RawUser; body?: string; created_at?: string; submitted_at?: string; html_url?: string; state?: string }

const time = (value?: string) => value ? Date.parse(value) : undefined

/** The Verificações tab: the pull request of the checkout's branch, its checks, comments and reviews. */
export async function pullRequest(store: Store, { target }: Command) {
  const { path } = readyCheckout(store, target)
  const remote = webUrl((await git(path, ['remote', 'get-url', 'origin']).catch(() => '')).trim())
  if (remote?.host !== 'github.com') throw appError('theOriginRemoteIsNotOnGithub')
  const { branch } = await checkoutStatus(path)
  if (!branch) return { pr: null, branch: null, checks: [], comments: [] }
  const repo = remote.url.replace('https://github.com/', '')
  let raw: string
  try {
    raw = await gh(path, ['pr', 'view', branch, '-R', repo, '--json', 'number,title,state,isDraft,url,updatedAt,statusCheckRollup'])
  } catch (error) {
    if (/no pull requests? found/i.test(String((error as { stderr?: string }).stderr ?? (error as Error).message)))
      return { pr: null, branch, checks: [], comments: [] }
    throw error
  }
  const pr = JSON.parse(raw) as { number: number; title: string; state: string; isDraft: boolean; url: string; updatedAt: string; statusCheckRollup?: RawCheck[] }
  const checks = (pr.statusCheckRollup ?? []).map(c => ({
    name: c.name ?? c.context ?? 'Check', status: c.status ?? null, conclusion: c.conclusion ?? c.state ?? null,
    url: c.detailsUrl ?? c.targetUrl ?? null, startedAt: time(c.startedAt), completedAt: time(c.completedAt),
  }))
  const api = (route: string) => gh(path, ['api', '--paginate', route]).then(out => JSON.parse(out.replace(/\]\s*\[/g, ',')) as RawComment[])
  const [comments, reviews] = await Promise.all([
    api(`repos/${repo}/issues/${pr.number}/comments`), api(`repos/${repo}/pulls/${pr.number}/reviews`),
  ])
  const entries = [
    ...comments.map(c => ({ kind: 'comment', at: time(c.created_at), body: c.body ?? '', url: c.html_url ?? null, user: c.user })),
    // A review without a body is only an approval or a request for changes: it shows as its state.
    ...reviews.map(r => ({ kind: 'review', at: time(r.submitted_at), body: r.body || '', state: r.state, url: r.html_url ?? null, user: r.user })),
  ].map(({ user, ...entry }) => ({ ...entry, author: user?.login ?? 'desconhecido', bot: user?.type === 'Bot' }))
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
  return {
    branch,
    pr: { number: pr.number, title: pr.title, state: pr.state, draft: pr.isDraft, url: pr.url, updatedAt: time(pr.updatedAt) },
    checks, comments: entries,
  }
}
