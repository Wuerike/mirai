import { appError } from "@mirai/contracts"
import { runTool } from '../environment/process'
import { createHash } from 'node:crypto'
import { lstat, readlink } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { parseStatus, type Command, type Status } from '@mirai/contracts'
import { nativeTools, platform } from '../environment/native'
import { readyCheckout } from '../files/files'
import { assertWritable } from '../files/manage'
import type { Store } from '../storage/database'

/** Runs git in a checkout; a failure carries the last line git printed, which names what went wrong. */
export async function git(cwd: string, args: string[], { network = false, action = 'gitRun' }: {network?:boolean; action?:'gitRun'|'gitStatus'|'gitStage'|'gitUnstage'|'gitDiscard'|'gitCommit'|'gitPull'|'gitPush'} = {}) {
  try {
    // Paths from the window are names, never patterns: `[ab].md` is that file, not a.md and b.md.
    const {stdout} = await runTool(nativeTools().git, ['-c', 'core.quotepath=off', '--literal-pathspecs', ...args], {
      cwd, timeout: network ? 120_000 : 30_000, maxBuffer: 16 * 1024 * 1024,
      env: { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return stdout
  } catch (error) {
    const {stderr = '', stdout = ''} = error as {stderr?:string; stdout?:string}
    const detail = `${stderr}\n${stdout}`.trim().split(/\r?\n/).filter(Boolean).pop()
    throw appError(action, detail ? `: ${detail}` : '')
  }
}

async function rawStatus(path: string, deletedIndexBlobs?: Map<string,string>, deletedIndexLinks?: Map<string,string>) {
  return parseStatus(await git(path, ['--no-optional-locks','status','--find-renames','--porcelain=v2','-z','--branch','--untracked-files=all'],
    {action:'gitStatus'}), deletedIndexBlobs, deletedIndexLinks)
}

export async function checkoutStatus(path: string): Promise<Status> {
  const blobs = new Map<string,string>()
  const links = new Map<string,string>()
  const status = await rawStatus(path, blobs, links)
  const fresh = status.changes.filter(change => change.letter === 'U')
  if ((!blobs.size && !links.size) || !fresh.length) return status
  const removed = new Map<string,string[]>(), added = new Map<string,string[]>()
  const record = (map: Map<string,string[]>, hash: string, name: string) => {
    const names = map.get(hash)
    if (names) names.push(name)
    else map.set(hash,[name])
  }
  for (const [name, hash] of blobs) record(removed,hash,name)
  // Links and regular files may have identical blob IDs, but Git does not pair them.
  for (const [name, hash] of links) record(removed,'link:'+hash,name)
  const linkHashLength = links.values().next().value?.length
  // Bound argument length across platforms. Hashing uses Git's clean conversion, without writing objects.
  for (let start=0; start<fresh.length; start+=8) {
    const names: string[] = []
    for (const {path:name} of fresh.slice(start,start+8)) {
      const stat = await lstat(join(path,name)).catch(()=>undefined)
      if (!stat) return status
      if (stat.isFile() && blobs.size) names.push(name)
      if (stat.isSymbolicLink() && linkHashLength) {
        // Git stores the raw target bytes as a blob, even for a dangling link.
        const target = await readlink(join(path,name),{encoding:'buffer'}).catch(()=>undefined)
        if (!target) return status
        const hash = createHash(linkHashLength===64 ? 'sha256' : 'sha1')
          .update('blob '+target.length+'\0').update(target).digest('hex')
        record(added,'link:'+hash,name)
      }
    }
    if (!names.length) continue
    const output = await git(path,['hash-object','--',...names]).catch(()=>undefined)
    if (!output) return status
    output.trimEnd().split(/\r?\n/).forEach((hash,i) => { record(added,hash,names[i]) })
  }
  const sources = new Set<string>(), moves = new Map<string,string>()
  for (const [hash, olds] of removed) {
    const news = added.get(hash)
    if (olds.length === 1 && news?.length === 1) {
      sources.add(olds[0]); moves.set(news[0],olds[0])
    }
  }
  status.changes = status.changes.filter(c => !sources.has(c.path)).map(c =>
    moves.has(c.path) ? {path:c.path, letter:'R', from:moves.get(c.path)} : c)
  return status
}

const pathList = (value: unknown) => {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(p => typeof p !== 'string' || !p || p.includes('\0') || win32.isAbsolute(p) ||
    (process.platform==='win32' && p.includes('\\')) || p.split('/').some(part => !part || part === '.' || part === '..')))
    throw appError('invalidPaths')
  return value as string[]
}

/** The Alterações tab: status, stage, unstage, discard, commit, pull and push of one project's checkout. */
export async function checkoutGit(store: Store, { action, target, payload }: Command) {
  const { path } = readyCheckout(store, target)
  if (action === 'git.status') return { ...await checkoutStatus(path) }
  assertWritable(store, target)
  let files = pathList(payload.paths)
  if (files.length && (action === 'git.stage' || action === 'git.unstage')) {
    const status = await checkoutStatus(path)
    const side = action === 'git.stage' ? status.changes : status.staged
    const selected = new Set(files)
    for (const change of side) {
      if (change.from && selected.has(change.path)) selected.add(change.from)
    }
    files = [...selected]
  }
  if (action === 'git.stage') await git(path, ['add', '-A', '--', ...(files.length ? files : ['.'])], { action: 'gitStage' })
  else if (action === 'git.unstage') {
    const head = await git(path, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false)
    // Before the first commit there is no HEAD to restore the index from: unstaging is removing from the index.
    if (head) await git(path, ['restore', '--staged', '--', ...(files.length ? files : ['.'])], { action: 'gitUnstage' })
    else await git(path, ['rm', '-r', '-q', '--cached', '--', ...(files.length ? files : ['.'])], { action: 'gitUnstage' })
  }
  else if (action === 'git.discard') {
    if (!files.length) throw appError('selectAtLeastOneFile')
    const status = await rawStatus(path)
    const untracked = new Set(status.changes.filter(c => c.letter === 'U').map(c => c.path))
    const tracked = files.filter(f => !untracked.has(f))
    if (tracked.length) await git(path, ['restore', '--worktree', '--', ...tracked], { action: 'gitDiscard' })
    // Only paths git itself reports as untracked reach the trash, so a name from the window cannot point elsewhere.
    const fresh = files.filter(f => untracked.has(f)).map(f => join(path, f))
    if (fresh.length) {
      const moved = await platform.trash(fresh)
      if (moved.error) throw Error(moved.error)
    }
  }
  else if (action === 'git.commit') {
    const message = typeof payload.message === 'string' ? payload.message.trim() : ''
    if (!message) throw appError('enterACommitMessage')
    if (payload.all === true) await git(path, ['add', '-A'], { action: 'gitStage' })
    if (!(await checkoutStatus(path)).staged.length) throw appError('nothingToCommit')
    await git(path, ['commit', '-q', '-m', message], { action: 'gitCommit' })
  }
  else if (action === 'git.pull') await git(path, ['pull', '--ff-only'], { network: true, action: 'gitPull' })
  else if (action === 'git.push') {
    const status = await checkoutStatus(path)
    if (!status.branch) throw appError('detachedHeadNoBranchToPush')
    await git(path, status.upstream ? ['push'] : ['push', '-u', 'origin', status.branch], { network: true, action: 'gitPush' })
  }
  else throw appError('unknownGitAction')
  return { ...await checkoutStatus(path) }
}
