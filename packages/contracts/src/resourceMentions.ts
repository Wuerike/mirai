export type MentionResource = 'terminal'|'session'|'project'

export function resourceMention(kind:MentionResource,id:string,label:string) {
  return `@${kind}[id=${id},label=${encodeURIComponent(label)}]`
}

export function readResourceMention(token:string) {
  const match=/^@(terminal|session|project)\[id=([\w-]+),label=([^\s\]]*)\]$/.exec(token)
  if(!match)return
  try{return {kind:match[1] as MentionResource,id:match[2],label:decodeURIComponent(match[3])}}catch{return}
}

export function mentionsResource(text:string,kind:MentionResource,id:string) {
  return text.split(/\s+/).some(token=>{
    const mention=readResourceMention(token)
    return mention?.kind===kind && mention.id===id
  })
}


export function mentionNameKey(name:string) {
  return name.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
}
