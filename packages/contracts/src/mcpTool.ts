import {appError,isRecord,type Data} from './protocol.ts'

function sameValue(a:unknown,b:unknown,depth=0):boolean {
  if(a===b)return true
  if(depth>=48)return false
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameValue(v,b[i],depth+1))
  return isRecord(a)&&isRecord(b)&&Object.keys(a).length===Object.keys(b).length&&
    Object.entries(a).every(([k,v])=>Object.hasOwn(b,k)&&sameValue(v,b[k],depth+1))
}

// Local checks only. The server remains responsible for the full schema dialect.
// Do not evaluate patterns or resolve external schema references from the catalog.
function matches(value:unknown,definition:unknown,depth:number):boolean {
  if(depth>48||definition===false||typeof value==='number'&&!Number.isFinite(value))return false
  const schema=isRecord(definition)?definition:{}
  const kind=value===null?'null':Array.isArray(value)?'array':typeof value
  const types=Array.isArray(schema.type)?schema.type:[schema.type]
  if(schema.type!==undefined&&!types.includes(kind)&&!(types.includes('integer')&&Number.isInteger(value)))return false
  if(Array.isArray(schema.enum)&&!schema.enum.some(item=>sameValue(item,value)))return false
  if(Object.hasOwn(schema,'const')&&!sameValue(schema.const,value))return false
  if(Array.isArray(value))return value.every(item=>matches(item,schema.items,depth+1))
  if(isRecord(value)){
    if(Array.isArray(schema.required)&&schema.required.some(k=>typeof k!=='string'||!Object.hasOwn(value,k)))return false
    const fields=isRecord(schema.properties)?schema.properties:{}
    return Object.entries(value).every(([key,item])=>{
      const rule=Object.hasOwn(fields,key)?fields[key]:schema.patternProperties?undefined:schema.additionalProperties
      return matches(item,rule,depth+1)
    })
  }
  return value===null||['number','boolean','string'].includes(kind)
}

export function validMcpArguments(input:unknown,schema:unknown):input is Data {
  return isRecord(input)&&matches(input,schema,0)
}

export function mcpToolResult(result:Data):Data {
  if(!isRecord(result))throw appError('invalidResponse')
  if(result.isError||result.error)throw appError('codexComposerUnavailable')
  const clean:Data={}
  if(result.structuredContent!==undefined&&result.structuredContent!==null){
    if(!isRecord(result.structuredContent))throw appError('invalidResponse')
    clean.structuredContent=result.structuredContent
  }
  for(const key of ['content','contents']){
    const blocks=result[key]
    if(blocks===undefined)continue
    if(!Array.isArray(blocks))throw appError('invalidResponse')
    clean[key]=blocks.map(block=>{
      if(!isRecord(block))throw appError('invalidResponse')
      if((block.type===undefined||block.type==='text')&&typeof block.text==='string')
        return block.type?{type:'text',text:block.text}:{text:block.text}
      if((block.type==='image'||block.type==='audio')&&typeof block.data==='string'&&typeof block.mimeType==='string')
        return {type:block.type,data:block.data,mimeType:block.mimeType}
      if(block.type==='resource_link'&&typeof block.uri==='string'&&typeof block.name==='string')
        return {type:block.type,uri:block.uri,name:block.name}
      const resource=block.resource
      if(block.type==='resource'&&isRecord(resource)&&typeof resource.uri==='string'&&
        (typeof resource.text==='string'||typeof resource.blob==='string'))
        return {type:block.type,resource:{uri:resource.uri,...(typeof resource.text==='string'?{text:resource.text}:{blob:resource.blob})}}
      throw appError('invalidResponse')
    })
  }
  if(!Object.keys(clean).length)throw appError('invalidResponse')
  return clean
}
