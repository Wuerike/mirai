/** A changed path and the letter the Alterações tab shows for it. */
export interface Change { path: string; letter: 'M' | 'A' | 'D' | 'R' | 'U' | 'C'; from?: string }
export interface Status {
  branch: string | null; upstream: string | null; ahead: number; behind: number
  staged: Change[]; changes: Change[]; conflicts: Change[]
}

const letters: Record<string, Change['letter']> = { M: 'M', T: 'M', A: 'A', C: 'A', D: 'D', R: 'R' }

/** `git status --porcelain=v2 -z --branch` -> branch, upstream and the three lists, each sorted by path. */
export function parseStatus(output: string, deletedIndexBlobs?: Map<string,string>, deletedIndexLinks?: Map<string,string>): Status {
  const status: Status = { branch: null, upstream: null, ahead: 0, behind: 0, staged: [], changes: [], conflicts: [] }
  const records = output.split('\0')
  for (let i = 0; i < records.length; i++) {
    const record = records[i]
    if (!record) continue
    if (record.startsWith('# branch.head ')) { const head = record.slice(14); status.branch = head === '(detached)' ? null : head }
    else if (record.startsWith('# branch.upstream ')) status.upstream = record.slice(18)
    else if (record.startsWith('# branch.ab ')) {
      const [ahead, behind] = record.slice(12).split(' ')
      status.ahead = Math.abs(Number(ahead)); status.behind = Math.abs(Number(behind))
    }
    else if (record.startsWith('? ')) status.changes.push({ path: record.slice(2), letter: 'U' })
    else if (record.startsWith('u ')) status.conflicts.push({ path: record.split(' ').slice(10).join(' '), letter: 'C' })
    else if (record.startsWith('1 ') || record.startsWith('2 ')) {
      const fields = record.split(' '), xy = fields[1], renamed = record.startsWith('2 ')
      const path = fields.slice(renamed ? 9 : 8).join(' ')
      const from = renamed ? records[++i] : undefined
      const index = letters[xy[0]], worktree = letters[xy[1]]
      if (index) status.staged.push({ path, letter: index, ...(from && index === 'R' ? { from } : {}) })
      if (worktree) status.changes.push({ path, letter: worktree, ...(from && worktree === 'R' ? { from } : {}) })
      if (worktree === 'D') {
        if (fields[4].startsWith('100')) deletedIndexBlobs?.set(path, fields[7])
        if (fields[4] === '120000') deletedIndexLinks?.set(path, fields[7])
      }
    }
  }
  for (const list of [status.staged, status.changes, status.conflicts]) list.sort((a, b) => a.path.localeCompare(b.path))
  return status
}

/** Files with any change, counted once even when they are staged and changed again. */
export function changedCount(status: Pick<Status, 'staged' | 'changes' | 'conflicts'>) {
  return new Set([...status.staged, ...status.changes, ...status.conflicts].map(c => c.path)).size
}

/** A null side is absent. An empty string is a complete, empty file. */
export type FileDiffVersions =
  | { kind:'text'; original:string|null; modified:string|null }
  | { kind:'binary' }
  | { kind:'unavailable' }

export type BaseInfo={label:string;local?:boolean;choices?:string[];count?:number;commit?:string;head?:string}
export type BasePreviewData={label:string;commit:string;head:string;branch:string;files:string[];commits:string[];conflicts:string[]|null;dirty:boolean;revision:string}
export type BaseOperation={id:string;version?:string;stashAvailable?:boolean;collisions?:string[];stage:'recovery'|'protect'|'integrate'|'merge'|'aborting'|'restore'|'applying'|'restoreConflict'|'release';head:string;commit:string;branch:string;label:string;stash?:string;integrated?:string}
export type ConflictFile={file:string;revision:string;binary:boolean;ancestor:string|null;mine:string|null;incoming:string|null;result:string|null}

/** A canonical GitHub origin, without credentials, redirects or a query string. */
export function githubRepository(value:string){
  return /^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(value)&&new URL(value).href===value
}
