import {ApplicationError,appError,isRecord} from '@mirai/contracts'
import {classify} from '../tabs/tabRecovery'

type Column={name:string;type:string}
export type Result={columns:Field[];rows:unknown[][];more:boolean;elapsed:number;schema:Field[]}
type Field=Column&{key:string}

// SQL permits repeated names in a projection.
function keyed(columns:Column[]){
  const counts=new Map<string,number>()
  return columns.map(({name,type})=>{
    const count=counts.get(name)??0
    counts.set(name,count+1)
    return {name,type,key:`${count}-${name}`}
  })
}

export const queryLimit=10000
export function reviewQuery(cause:string){
  return ['querySyntax','emptyQuery','invalidQuery','queryTooLong','queryAccessDenied'].includes(cause)
}

export function queryProblem(error:unknown,sql:string){
  const cause=classify(error)
  const number=cause==='querySyntax'&&error instanceof ApplicationError?error.issue.args[0]:undefined
  const line=number&&/^[1-9]\d{0,5}$/.test(number)&&Number(number)<=sql.split(/\r\n?|\n/).length?Number(number):undefined
  return {cause,line}
}

function columns(value:unknown):value is Column[]{
  return Array.isArray(value)&&value.length>0&&value.every(column=>isRecord(column)&&
    typeof column.name==='string'&&typeof column.type==='string'&&column.type.length>0)
}

export function checkedQuery(reply:unknown):Result{
  if(!isRecord(reply))throw appError('invalidResponse')
  const {columns:fields,rows,more,elapsed,schema}=reply
  if(!columns(fields)||!columns(schema)||!Array.isArray(rows)||rows.length>queryLimit||
    typeof more!=='boolean'||more&&rows.length!==queryLimit||
    typeof elapsed!=='number'||!Number.isSafeInteger(elapsed)||elapsed<0||
    rows.some(row=>!Array.isArray(row)||row.length!==fields.length))throw appError('invalidResponse')
  return {columns:keyed(fields),rows,more,elapsed,schema:keyed(schema)}
}

// The service interrupts SQL after two minutes. Also bound a lost IPC response.
export async function queryResponse(read:()=>Promise<unknown>){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return checkedQuery(await Promise.race([read(),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(appError('queryTimedOut')),135000)
    })]))
  }finally{clearTimeout(timer)}
}
