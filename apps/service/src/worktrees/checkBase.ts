import {randomUUID} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {appError,type BaseInfo,type Target} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {readyCheckout} from '../files/files'
import {fetchBase,git,originFor} from './resolveBase'

const pending=new Map<string,Promise<string>>()
export function shareFetch(key:string,load:()=>Promise<string>){
 const previous=pending.get(key)
 if(previous)return previous
 const task=load().finally(()=>pending.delete(key))
 pending.set(key,task)
 return task
}

export function baseTarget(store:Store,target:Target){
 const {path}=readyCheckout(store,target)
 const row=store.sql.prepare('SELECT reference FROM inclusions WHERE workspace_id=? AND project_id=?').get(target.workspaceId!,target.projectId!)
 return {path,reference:String(row!.reference)}
}

export async function checkBase(path:string,reference:string,choice?:unknown):Promise<BaseInfo>{
 const origin=await originFor(path,reference)
 let remote=origin.remote
 if(origin.choices){
   const file=join(await git(path,'rev-parse','--absolute-git-dir'),'mirai-base')
   const selected=typeof choice==='string'?choice:await readFile(file,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error})
   if(!origin.choices.includes(selected))return {label:reference,choices:origin.choices}
   if(choice){
     await writeFile(file,selected)
     if(await readFile(file,'utf8')!==selected)throw appError('baseStale')
   }
   remote=selected
 }
 if(!remote)return {local:true,label:reference}
 const common=await git(path,'rev-parse','--path-format=absolute','--git-common-dir')
 const label=remote+'/'+origin.branch
 const commit=await shareFetch(JSON.stringify([common,remote,origin.source]),()=>fetchBase(path,remote!,origin.source,randomUUID()))
   .catch(()=>{throw appError('baseFetchFailed',label)})
 const head=await git(path,'rev-parse','HEAD')
 return {label,commit,head,count:Number(await git(path,'rev-list','--count',head+'..'+commit))}
}
