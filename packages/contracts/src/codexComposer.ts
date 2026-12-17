export interface CodexSkill {
  name: string
  path: string
  description: string
  scope: string
  plugin?: string
}

export interface SkillMention {
  start: number
  end: number
  name: string
  path: string
}

const skillName = '[a-zA-Z0-9_-]+(?:\\.[a-zA-Z0-9_-]+)*'
const skillToken = new RegExp(`(^|[\\s([{“‘"'])/(${skillName})(?:\\[mirai-skill=([^\\s\\]]+)\\])?(?=$|[\\s.,!?;:)\\]}"'”’…])`, 'g')
export const validSkillName = (name: string) => new RegExp(`^${skillName}$`).test(name)

/** The stored text carries explicit selections so queued and restored drafts keep the chosen path. */
export function skillReference(name: string, path: string) {
  return `/${name}[mirai-skill=${encodeURIComponent(path)}]`
}

export function skillTokens(text: string) {
  return [...text.matchAll(skillToken)].map(match => {
    const start = match.index + match[1].length
    let path: string | undefined
    try { if (match[3]) path = decodeURIComponent(match[3]) } catch { /* Leave malformed references as plain text. */ }
    return { start, end: match.index + match[0].length, name: match[2], path }
  })
}

export function decodeSkillMentions(text: string) {
  const mentions: SkillMention[] = []
  let offset = 0
  let plain = ''
  for (const token of skillTokens(text)) {
    if (!token.path) continue
    plain += text.slice(offset, token.start)
    const start = plain.length
    plain += '/' + token.name
    mentions.push({ ...token, path: token.path, start, end: plain.length })
    offset = token.end
  }
  return { text: plain + text.slice(offset), mentions }
}

export type CodexPanel = 'mcp' | 'skills' | 'status'

export interface CodexMcpServer {
  name: string
  environmentId?: string
  state?: string
  auth?: string
  origin?: string
  plugin?: string
  error?: string
  editable: boolean
  tools: { name: string; description?: string; schema?: unknown; readOnly: boolean }[]
  resources: { uri: string; name: string; description?: string }[]
  templates: { uri: string; name: string; description?: string }[]
}
