import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { parseStatus, type Command, type Status } from '@mirai/contracts'
import { nativeTools, platform } from '../environment/native'
import { readyCheckout } from '../files/files'
import { assertWritable } from '../files/manage'
import type { Store } from '../storage/database'

/** Runs git in a checkout; a failure carries the last line git printed, which names what went wrong. */
export function git(cwd: string, args: string[], { network = false, action = 'executar o git' } = {}) {
  return new Promise<string>((resolve, reject) => {
    // Paths from the window are names, never patterns: `[ab].md` is that file, not a.md and b.md.
    execFile(nativeTools().git, ['-c', 'core.quotepath=off', '--literal-pathspecs', ...args], {
      cwd, encoding: 'utf8', timeout: network ? 120_000 : 30_000, maxBuffer: 16 * 1024 * 1024,
      env: { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout)
      const detail = `${stderr}\n${stdout}`.trim().split(/\r?\n/).filter(Boolean).pop()
      reject(Error(`Não foi possível ${action}${detail ? `: ${detail}` : ''}`))
    })
  })
}

export async function checkoutStatus(path: string): Promise<Status> {
  return parseStatus(await git(path, ['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all'], { action: 'ler o status' }))
}

const pathList = (value: unknown) => {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(p => typeof p !== 'string' || !p || p.includes('\0') || p.split('/').includes('..')))
    throw Error('Caminhos inválidos')
  return value as string[]
}

/** The Alterações tab: status, stage, unstage, discard, commit, pull and push of one project's checkout. */
export async function checkoutGit(store: Store, { action, target, payload }: Command) {
  const { path } = readyCheckout(store, target)
  if (action === 'git.status') return { ...await checkoutStatus(path) }
  assertWritable(store, target)
  const files = pathList(payload.paths)
  if (action === 'git.stage') await git(path, ['add', '-A', '--', ...(files.length ? files : ['.'])], { action: 'fazer stage' })
  else if (action === 'git.unstage') {
    const head = await git(path, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false)
    // Before the first commit there is no HEAD to restore the index from: unstaging is removing from the index.
    if (head) await git(path, ['restore', '--staged', '--', ...(files.length ? files : ['.'])], { action: 'desfazer o stage' })
    else await git(path, ['rm', '-r', '-q', '--cached', '--', ...(files.length ? files : ['.'])], { action: 'desfazer o stage' })
  }
  else if (action === 'git.discard') {
    if (!files.length) throw Error('Selecione ao menos um arquivo')
    const status = await checkoutStatus(path)
    const untracked = new Set(status.changes.filter(c => c.letter === 'U').map(c => c.path))
    const tracked = files.filter(f => !untracked.has(f))
    if (tracked.length) await git(path, ['restore', '--worktree', '--', ...tracked], { action: 'descartar as alterações' })
    // Only paths git itself reports as untracked reach the trash, so a name from the window cannot point elsewhere.
    const fresh = files.filter(f => untracked.has(f)).map(f => join(path, f))
    if (fresh.length) {
      const moved = await platform.trash(fresh)
      if (moved.error) throw Error(moved.error)
    }
  }
  else if (action === 'git.commit') {
    const message = typeof payload.message === 'string' ? payload.message.trim() : ''
    if (!message) throw Error('Escreva a mensagem do commit')
    if (payload.all === true) await git(path, ['add', '-A'], { action: 'fazer stage' })
    if (!(await checkoutStatus(path)).staged.length) throw Error('Nada para commit')
    await git(path, ['commit', '-q', '-m', message], { action: 'criar o commit' })
  }
  else if (action === 'git.pull') await git(path, ['pull', '--ff-only'], { network: true, action: 'fazer pull' })
  else if (action === 'git.push') {
    const status = await checkoutStatus(path)
    if (!status.branch) throw Error('HEAD destacado: não há branch para enviar')
    await git(path, status.upstream ? ['push'] : ['push', '-u', 'origin', status.branch], { network: true, action: 'fazer push' })
  }
  else throw Error('Ação de git desconhecida')
  return { ...await checkoutStatus(path) }
}
