export type MentionResource = 'terminal'|'session'|'project'

export function resourceMention(kind:MentionResource,id:string,label:string) {
  return `@${kind}[id=${id},label=${encodeURIComponent(label)}]`
}

export function readResourceMention(token:string) {
  const match=/^@(terminal|session|project)\[id=([\w-]+),label=([^\s\]]*)\]$/.exec(token)
  if(!match)return
  try{return {kind:match[1] as MentionResource,id:match[2],label:decodeURIComponent(match[3])}}catch{return}
}

export function resourceMentionSyntax(token:string) {
  return /^@(terminal|session|project)\[/.test(token)
}

export function resourceMentions(text:string) {
  return [...text.matchAll(/(?:^|\s)(@(terminal|session|project)\[id=[\w-]+,label=[^\s\]]*\])(?=$|[\s.,!?;:)}\]])/g)]
    .flatMap(match=>{const mention=readResourceMention(match[1]);return mention?[mention]:[]})
}

export function mentionsResource(text:string,kind:MentionResource,id:string) {
  return resourceMentions(text).some(mention=>mention.kind===kind&&mention.id===id)
}


export function mentionNameKey(name:string) {
  return name.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
}
