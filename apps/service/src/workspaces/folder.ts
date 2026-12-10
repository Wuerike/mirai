import { lstatSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export function workspaceRoot() {
  return process.env.MIRAI_WORKSPACE_ROOT ? resolve(process.env.MIRAI_WORKSPACE_ROOT) : join(homedir(),'mirai','workspaces')
}

export function activityFolder(root: string, title: string, reserve = false, claimed?: (path: string) => boolean) {
  const slug = title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'workspace'
  if (reserve) mkdirSync(root,{recursive:true,mode:0o700})
  for (let n=1; ; n++) {
    const suffix = n===1 ? '' : '-'+n
    const path = join(root,slug.slice(0,64-suffix.length).replace(/-$/,'')+suffix)
    if (claimed?.(path)) continue
    if (!reserve) {
      if (!lstatSync(path,{throwIfNoEntry:false})) return path
      continue
    }
    try { mkdirSync(path,{mode:0o700}); return path }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
  }
}
