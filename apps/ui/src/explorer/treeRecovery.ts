import {appError,command,isInside,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {baseName,joinPath,type Cache,type Entry} from './tree'

type Send=(request:Command)=>Promise<Data>
type Snapshot={cache:Cache;root:string;issues:Map<string,ActionReport>;busy:Set<string>}
export function treeFailure(operation:'files.list'|'git.status'|'draft.read',error:unknown,previous?:ActionReport):ActionReport{
  return {operation,intent:'treeRead',cause:classify(error),outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}
}
export function checkedDirectory(result:Data){
  const {path,entries}=result
  const names=new Set<string>()
  if(typeof path!=='string'||!path||!Array.isArray(entries))throw appError('invalidResponse')
  for(const item of entries){
    if(!item||typeof item.name!=='string'||!item.name||['.','..'].includes(item.name)||
      item.name.includes('/')||item.name.includes('\0')||typeof item.directory!=='boolean'||names.has(item.name)||
      item.identity!==undefined&&(typeof item.identity!=='string'||!item.identity))throw appError('invalidResponse')
    names.add(item.name)
  }
  return {path,entries:entries as Entry[]}
}

export function directoryReader(target:Target,send:Send){
  let state:Snapshot={cache:{},root:'',issues:new Map(),busy:new Set()}
  const active=new Map<string,symbol>()
  const listeners=new Set<()=>void>()
  function publish(next:Snapshot){
    state=next
    for(const listen of listeners)listen()
  }
  async function load(dir:string,manual=false){
    if(manual&&active.has(dir))return
    const token=Symbol()
    active.set(dir,token)
    if(state.issues.has(dir))publish({...state,busy:new Set(state.busy).add(dir)})
    try{
      const result=checkedDirectory(await detailCall(send,command('files.list',target,{path:dir,identities:true})))
      if(active.get(dir)!==token)return
      const issues=new Map(state.issues),busy=new Set(state.busy)
      issues.delete(dir)
      busy.delete(dir)
      const cache:Cache={...state.cache,[dir]:{entries:result.entries}}
      const folders=new Set(result.entries.filter(item=>item.directory).map(item=>joinPath(dir,item.name)))
      // A verified parent listing retires removed subtrees and any reads still in flight.
      for(const child of new Set([...Object.keys(cache),...active.keys(),...issues.keys()])){
        if(child===dir||!isInside(child,dir))continue
        const name=child.slice(dir?dir.length+1:0).split('/')[0]
        if(folders.has(joinPath(dir,name)))continue
        active.delete(child)
        delete cache[child]
        issues.delete(child)
        busy.delete(child)
      }
      publish({cache,root:dir?state.root:result.path,issues,busy})
    }catch(error){
      if(active.get(dir)!==token)return
      const issues=new Map(state.issues),busy=new Set(state.busy)
      busy.delete(dir)
      issues.set(dir,treeFailure('files.list',error,issues.get(dir)))
      const cache=state.cache[dir]?.entries?state.cache:{...state.cache,[dir]:{}}
      publish({...state,cache,issues,busy})
    }finally{if(active.get(dir)===token)active.delete(dir)}
  }
  return {
    load,get:()=>state,
    subscribe:(listen:()=>void)=>{listeners.add(listen);return ()=>{listeners.delete(listen)}},
  }
}

export async function checkDrafts(paths:string[],open:string[],read:(path:string)=>Promise<{dirty:boolean}>){
  const unsaved:string[]=[]
  for(const path of open){
    if(!paths.some(item=>isInside(path,item)))continue
    const draft=await read(path)
    if(typeof draft?.dirty!=='boolean')throw appError('invalidResponse')
    if(draft.dirty)unsaved.push(baseName(path))
  }
  return unsaved
}
