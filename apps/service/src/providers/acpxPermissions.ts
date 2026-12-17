import { isRecord,type Data } from '@mirai/contracts'
import type { AcpElicitationRequest,AcpElicitationResponse,AcpPermissionDecision,AcpPermissionRequest } from 'acpx/runtime'
import { isGlobalSessionTool } from '../sessions/permissions'
import type { Question } from '../sessions/requests'
import { accessUnchanged,currentAccess,type Permissions,type ProviderId } from './provider'

const nativeTools:Record<string,string> = { execute:'Bash',edit:'Edit',fetch:'WebFetch',read:'Read',search:'Grep' }

export async function approveAcpx(permissions:Permissions,provider:ProviderId,turnId:string,request:AcpPermissionRequest,
  signal:AbortSignal):Promise<AcpPermissionDecision>{
  const tool=request.raw.toolCall
  const toolName=tool.name??('toolName' in tool?tool.toolName:undefined)
  const identifiers=[tool.title,tool.kind,toolName]
  const prohibited=identifiers.some(name=>isGlobalSessionTool(name)||
    provider==='copilot'&&(name==='write_agent'||name==='read_agent'))
  const before=currentAccess(permissions)
  if(prohibited||before.mediated||provider==='codex')return {outcome:'reject_once'}
  const kind=request.inferredKind
  const name=(kind&&nativeTools[kind])??String(toolName??tool.title??kind??'Tool')
  const raw=tool.rawInput
  const localRead=tool.kind==='read'||tool.kind==='search'&&['glob','grep','list'].includes(String(toolName))
  const answer=await permissions.ask(turnId,{kind:'approval',tool:name,input:{...tool,...(isRecord(raw)?raw:{})},signal,
    ...(kind==='execute'?{access:'terminal'}:localRead?{access:'read'}:{})})
  if(signal.aborted)return {outcome:'cancel'}
  const accepted=(answer.decision==='allow'||answer.decision==='allowSession')&&accessUnchanged(before,currentAccess(permissions))
  return {outcome:accepted?'allow_once':'reject_once'}
}

function values(value:unknown):string[]{
  return Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[]
}

function formOptions(schema:Data):Question['options']{
  if(schema.type==='boolean')return [{label:'true'},{label:'false'}]
  const options=values(schema.enum).map(label=>({label}))
  if(options.length)return options
  const choices=schema.oneOf??schema.anyOf
  return Array.isArray(choices)?choices.flatMap(option=>isRecord(option)&&typeof option.const==='string'?
    [{label:option.const,description:typeof option.title==='string'?option.title:undefined}]:[]):[]
}

type FormValue=string|string[]|boolean|number

function formValue(schema:Data,options:Question['options'],value:string|string[]|undefined):FormValue|undefined{
  if(value===undefined)return
  const matches=(text:string)=>options.some(option=>option.label===text)
  if(schema.type==='array')return Array.isArray(value)&&value.every(matches)?value:undefined
  if(typeof value!=='string'||options.length&&!matches(value))return
  if(schema.type==='boolean')return value==='true'
  if(schema.type==='integer'||schema.type==='number'){
    const number=Number(value)
    if(Number.isFinite(number)&&(schema.type!=='integer'||Number.isInteger(number))&&
      (typeof schema.minimum!=='number'||number>=schema.minimum)&&(typeof schema.maximum!=='number'||number<=schema.maximum))
      return number
    return
  }
  return schema.type==='string'?value:undefined
}

export async function askAcpx(permissions:Permissions,turnId:string,request:AcpElicitationRequest,
  signal:AbortSignal):Promise<AcpElicitationResponse>{
  if(request.mode!=='form'||!('requestedSchema' in request))return {action:'decline'}
  const schema=request.requestedSchema
  if(!isRecord(schema)||!isRecord(schema.properties))return {action:'decline'}
  const required=new Set(values(schema.required))
  const definitions=Object.entries(schema.properties)
  const fields=definitions.flatMap(([key,field])=>{
    if(!isRecord(field)||!['string','integer','number','boolean','array'].includes(String(field.type)))return []
    const multiSelect=field.type==='array'
    const options=formOptions(multiSelect&&isRecord(field.items)?field.items:field)
    if(multiSelect&&!options.length)return []
    const title=typeof field.title==='string'?field.title:key
    const question:Question={question:title===key?key:`${title} (${key})`,
      ...(typeof field.description==='string'&&{header:field.description}),options,multiSelect,required:required.has(key)}
    return [{key,field,question}]
  })
  if(!fields.length||fields.length!==definitions.length)return {action:'decline'}
  const answer=await permissions.ask(turnId,{kind:'question',tool:'AskUserQuestion',input:{message:request.message},
    questions:fields.map(field=>field.question),signal})
  if(signal.aborted||answer.decision==='expired')return {action:'cancel'}
  if(answer.decision!=='answer')return {action:'decline'}
  const content:Record<string,FormValue>=Object.create(null)
  for(const {key,field,question} of fields){
    const selection=question.multiSelect?answer.selections?.[question.question]:answer.answers?.[question.question]
    if(selection===undefined&&!question.required)continue
    const value=formValue(field,question.options,selection)
    if(value===undefined)return {action:'decline'}
    content[key]=value
  }
  return {action:'accept',content}
}
