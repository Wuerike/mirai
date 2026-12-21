import { readResourceMention, resourceMentionSyntax } from '@mirai/contracts'

/**
 * File mentions shown short in the composer: `@ElasticSearchProbe.cs` stands for
 * `@worktrees/…/HealthChecks/ElasticSearchProbe.cs`, which is what the agent receives.
 * The map goes from the short token to the full one; a name two files share takes its parent folder too.
 */
export type Mentions = Map<string, string>

// A word joiner distinguishes a selected resource from identical ordinary text in the textarea.
// Unlike the persisted markup, it occupies no visible space and keeps punctuation outside the chip.
const marker='\u2060'
// Skip fenced excerpts so a literal @name cannot expand to a file mentioned elsewhere.
const token = /(^|[\t\n\r ])(@[^\t\n\r ]*?\u2060|@(?:terminal|session|project)\[id=[\w-]+,label=[^\s\]]*\](?=$|[\s.,!?;:)}\]])|@"[^"\n]+"|@[^\t\n\r "]+)|^(`{3,})\r?\n[\s\S]*?^\3\r?$/gm
const pathOf = (mention: string) => mention.startsWith('@"') ? mention.slice(2, -1) : mention.slice(1)
const tokenOf = (path: string) => path.includes(' ') ? `@"${path}"` : `@${path}`

/** The text with each `@path/with/folders` replaced by its short form, recorded in `mentions`. */
export function shorten(text: string, mentions: Mentions) {
  return text.replace(token, (whole, lead: string, mention: string) => {
    if (!mention || mentions.has(mention)) return whole
    const resource = readResourceMention(mention)
    if (resource) {
      const name = resource.label.replace(/[\r\n]/g, ' ').trim() || resource.kind
      const resourceToken = (label:string) => '@'+label.replace(/\s/g,'\u00a0')+marker
      let short = resourceToken(name)
      for (let number=2; mentions.has(short) && mentions.get(short)!==mention; number++) short=resourceToken(`${name} (${number})`)
      mentions.set(short,mention)
      return lead + short
    }
    if(resourceMentionSyntax(mention))return whole
    const path = pathOf(mention), folder = path.endsWith('/') ? '/' : ''
    if (!path.replace(/\/+$/, '').includes('/')) return whole
    const parts = path.replace(/\/+$/, '').split('/')
    for (let count = 1; count <= parts.length; count++) {
      const short = tokenOf(parts.slice(-count).join('/') + folder)
      const taken = mentions.get(short)
      if (!taken || taken === mention) { mentions.set(short, mention); return lead + short }
    }
    return whole
  })
}

/** The text the agent receives: every short mention back to its full path. */
export function expand(text: string, mentions: Mentions) {
  return text.replace(token, (whole, lead: string, mention: string) => {
    if (!mention) return whole
    const full = mentions.get(mention)
    return full ? lead + full : lead + mention.replaceAll(marker,'')
  })
}

/** The text split into plain runs and mentions, for drawing mentions apart. */
export function mentionParts(text: string, known?: (mention: string) => boolean) {
  const parts: { text: string; mention?: true }[] = []
  let last = 0
  for (const match of text.matchAll(token)) {
    if (!match[2]) continue
    const start = match.index + match[1].length
    if (known && !known(match[2])) continue
    if (start > last) parts.push({ text: text.slice(last, start) })
    parts.push({ text: match[2], mention: true })
    last = start + match[2].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** The name a sent mention shows: its last part, the full path staying in the tooltip. */
export function mentionName(mention: string) {
  const resource = readResourceMention(mention)
  if(resource)return '@'+resource.label
  const path = pathOf(mention).replace(/\/+$/, '')
  return `@${path.split('/').at(-1)}`
}


export function pruneResourceMentions(text:string,mentions:Mentions) {
  const used=new Set(mentionParts(text).filter(part=>part.mention).map(part=>part.text))
  for(const [short,full] of mentions)if(readResourceMention(full)&&!used.has(short))mentions.delete(short)
}

/** The desktop service returns native paths, including drive letters on Windows. */
export function workspacePath(absolute:string,workspace:string) {
  const path=absolute.replaceAll('\\','/')
  if(!workspace)return path
  const prefix=workspace.replaceAll('\\','/').replace(/\/+$/,'')+'/'
  const parent=path.slice(0,prefix.length)
  const inside=/^[a-z]:\//i.test(prefix) || prefix.startsWith('//') ?
    parent.toLowerCase()===prefix.toLowerCase() : parent===prefix
  return inside ? path.slice(prefix.length) : path
}
