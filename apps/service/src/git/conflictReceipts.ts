import {createHash} from 'node:crypto'
import {appError,isRecord,type Command,type Data} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {readyCheckout} from '../files/files'
import {assertWritable} from '../files/manage'
import {conflictVersion} from './conflictVersion'
import {checkoutBusy,pendingOperation,integrationCommand,recoverySnapshot} from './baseIntegration'
import {conflictCommand} from './baseConflict'

type Receipt={signature:string;running:boolean;after?:string}
const logs=new WeakMap<Store,Map<string,Receipt>>()
const digest=(values:unknown[])=>createHash('sha256').update(JSON.stringify(values)).digest('hex')
const actions=['base.resolve','base.abort','base.finish','base.resume','base.preserve']

function signature(action:string,p:Data){
 return digest([action,p.id,p.version,p.file,p.revision,p.choice,p.result])
}

export async function conflictAction(store:Store,request:Command){
 assertWritable(store,request.target)
 const {path}=readyCheckout(store,request.target)
 const {operationId}=request.payload
 const checking=request.action==='base.pending'
 const input=checking?request.payload.payload:request.payload
 const action=checking?request.payload.action:request.action
 if(!isRecord(input)||typeof operationId!=='string'||!operationId||typeof action!=='string'||!actions.includes(action)||
   typeof input.id!=='string'||!input.id)throw appError('baseStale')
 const recovery=action==='base.resume'||action==='base.preserve'
 const key=digest([path,request.target.workspaceId,request.target.worktreeId,operationId])
 const log=logs.get(store)??new Map<string,Receipt>()
 logs.set(store,log)
 const previous=log.get(key)
 const token=signature(action,input)
 if(checking){
  if(previous?.running||checkoutBusy(path))return {status:'running',op:null}
  const active=await pendingOperation(path)
  const op=active?await recoverySnapshot(path,active):null
  if(previous&&token!==previous.signature||op&&op.id!==input.id)return {status:'unknown',op}
  const version=recovery&&op?op.version:await conflictVersion(path)
  if(checkoutBusy(path))return {status:'running',op:null}
  const status=previous?.after?previous.after===digest([version,op?.id,op?.stage])?'confirmed':'changed':
    !op||!input.version?'unknown':version===input.version?'unchanged':'changed'
  return {status,op}
 }
 if(previous)throw appError('baseStale')
 if(log.size>=256){
  const oldest=[...log].find(([,value])=>!value.running)
  if(!oldest)throw appError('baseInProgress')
  log.delete(oldest[0])
 }
 const receipt:Receipt={signature:token,running:true}
 log.set(key,receipt)
 try{
  const check=async()=>{
   const op=recovery?await pendingOperation(path):null
   const version=op?(await recoverySnapshot(path,op)).version:await conflictVersion(path)
   if(input.version!==version)throw appError('baseStale')
  }
  const reply=action==='base.resolve'?await conflictCommand(store,request,check):await integrationCommand(store,request,check)
  const op=reply.op&&recovery?await recoverySnapshot(path,reply.op):reply.op
  const version=recovery&&op?op.version:await conflictVersion(path)
  receipt.after=digest([version,op?.id,op?.stage])
  return {...reply,op,version}
 }finally{receipt.running=false}
}
