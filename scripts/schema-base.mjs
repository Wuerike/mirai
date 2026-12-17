import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { PR_BASE, PUSH_BEFORE, GITHUB_ENV } = process.env

let base = PR_BASE
if (!base && PUSH_BEFORE && !/^0+$/.test(PUSH_BEFORE)) base = PUSH_BEFORE
if (!base) {
  // Tag creation and workflow_dispatch have no "before" commit. Start at the prior release.
  try {
    base = git('describe', '--first-parent', '--tags', '--match', 'v[0-9]*', '--abbrev=0', 'HEAD^')
  } catch {
    base = 'HEAD^'
  }
}

try {
  const commit = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`)
  appendFileSync(GITHUB_ENV, `MIRAI_SCHEMA_BASE=${commit}\n`)
} catch (error) {
  throw new Error(`Não foi possível definir a revisão base do schema (${base})`, { cause: error })
}
