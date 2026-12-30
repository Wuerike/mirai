import { command, type FileVersions, type FileWatch, type Target } from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

const pollMs = 1_000
const reconcileMs = 7_000
type Kind = keyof FileVersions
type Query = {watcherId:string;dirs:string[];files:string[];cursor:number;generation?:string;reconcile?:boolean}
type Subscription = {kind:Kind; paths:Set<string>; seen:Map<string,string>; changed:(paths:string[])=>void; issue?:(report:ActionReport|undefined)=>void}
type Group = {
  target:Target; id:string; subscriptions:Set<Subscription>; cursor:number; generation?:string
  failures:number; epoch:number; checked:number; dirty:boolean; open:boolean; pending:boolean; immediate:boolean; timer?:ReturnType<typeof setTimeout>
}

/** Share one watch per file area. Subscribers only read entries whose disk version changed. */
export class VisibleFiles {
  private groups = new Map<string,Group>()
  constructor(private request:(target:Target,query:Query)=>Promise<FileWatch>) {}

  observe(target:Target,kind:Kind,paths:string[],changed:(paths:string[])=>void,issue?:Subscription['issue']) {
    const {environmentId,workspaceId,projectId,worktreeId} = target
    const key = JSON.stringify([environmentId,workspaceId,projectId,worktreeId])
    const group = this.groups.get(key) ?? {
      target:{environmentId,...workspaceId&&{workspaceId},...projectId&&{projectId},...worktreeId&&{worktreeId}},
      id:crypto.randomUUID(),subscriptions:new Set<Subscription>(),
      failures:0,cursor:0,epoch:0,checked:0,dirty:true,open:false,pending:false,immediate:false,
    }
    this.groups.set(key,group)
    const subscription:Subscription = {kind,paths:new Set(paths),seen:new Map(),changed,issue}
    group.subscriptions.add(subscription)
    const update = () => {
      group.dirty = true
      this.schedule(key,group,0)
    }
    update()
    return {
      setPaths: (next:string[]) => {
        if (!group.subscriptions.has(subscription)) return
        const paths = new Set(next)
        if (paths.size===subscription.paths.size && [...paths].every(path=>subscription.paths.has(path))) return
        for (const path of subscription.seen.keys()) if (!paths.has(path)) subscription.seen.delete(path)
        subscription.paths = paths
        update()
      },
      retry: () => { if (group.subscriptions.has(subscription)) this.restart(key,group) },
      close: () => { if (group.subscriptions.delete(subscription)) update() },
    }
  }

  resume() {
    for (const [key,group] of this.groups) this.restart(key,group)
  }

  private restart(key:string,group:Group) {
      group.epoch++
      group.cursor = 0
      group.generation = undefined
      group.dirty = true
      this.schedule(key,group,0)
  }

  private schedule(key:string,group:Group,delay:number) {
    if (group.pending) {
      if (!delay) group.immediate = true
      return
    }
    clearTimeout(group.timer)
    group.timer = setTimeout(()=>void this.poll(key,group),delay)
  }

  private async poll(key:string,group:Group) {
    group.pending = true
    group.immediate = false
    const wanted = {directories:new Set<string>(),files:new Set<string>()}
    for (const {kind,paths} of group.subscriptions) for (const path of paths) wanted[kind].add(path)
    const dirs = [...wanted.directories], files = [...wanted.files]
    const active = dirs.length>0 || files.length>0
    const epoch = group.epoch, started = Date.now()
    try {
      if (active) {
        const reconcile = group.dirty || started-group.checked>=reconcileMs
        group.dirty = false
        group.open = true
        const result = await this.request(group.target,{watcherId:group.id,dirs,files,cursor:group.cursor,generation:group.generation,reconcile})
        if (group.epoch!==epoch) return
        if (!result.generation || !Number.isSafeInteger(result.cursor) || result.cursor<0 || !result.versions ||
          ![result.versions.directories,result.versions.files].every(entries=>Array.isArray(entries) &&
            entries.every(pair=>Array.isArray(pair) && pair.length===2 && pair.every(value=>typeof value==='string')))) {
          throw new Error('Invalid watch response')
        }
        group.generation = result.generation
        group.cursor = result.cursor
        if (reconcile || result.reset) group.checked = started
        this.publish(group,result.versions)
        for (const sub of group.subscriptions) sub.issue?.(undefined)
        group.failures = 0
      } else if (group.open) {
        group.open = false
        group.cursor = 0
        group.generation = undefined
        await this.request(group.target,{watcherId:group.id,dirs,files,cursor:0})
      }
    } catch (error) {
      if(group.epoch!==epoch)return
      group.cursor = 0
      group.generation = undefined
      group.dirty = true
      if(active){
        this.readUnseen(group)
        if(++group.failures>=2){
          const report:ActionReport={intent:'treeRead',operation:'files.watch',cause:classify(error),outcome:'unavailable',
            attempts:[{operation:'files.watch',result:'failed'},{operation:'files.watch',result:'failed'}]}
          for(const sub of group.subscriptions)sub.issue?.(report)
        }
      }
    } finally {
      group.pending = false
      if (group.immediate || active) this.schedule(key,group,group.immediate ? 0 : Math.max(0,pollMs-(Date.now()-started)))
      else if (!group.subscriptions.size) this.groups.delete(key)
    }
  }

  /** A first read can still explain an unavailable area if the watch could not start. */
  private readUnseen(group:Group) {
    for(const {paths,seen,changed} of group.subscriptions) {
      const unseen=[...paths].filter(path=>!seen.has(path))
      for(const path of unseen)seen.set(path,'watch:unavailable')
      if(unseen.length)changed(unseen)
    }
  }

  private publish(group:Group,versions:FileVersions) {
    for (const {kind,paths,seen,changed} of group.subscriptions) {
      const updates:string[] = []
      for (const [path,version] of versions[kind]) {
        if (!paths.has(path) || seen.get(path)===version) continue
        seen.set(path,version)
        updates.push(path)
      }
      if (updates.length) changed(updates)
    }
  }
}

export const visibleFiles = new VisibleFiles(async (target,query)=>
  await detailCall(request=>window.mirai!.command(request),command('files.watch',target,query)) as FileWatch)

if (typeof window!=='undefined') {
  window.addEventListener('online',()=>visibleFiles.resume())
  window.addEventListener('pageshow',()=>visibleFiles.resume())
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) visibleFiles.resume() })
}
