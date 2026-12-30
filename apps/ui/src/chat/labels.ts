import { formats } from '../ui/format'
import type { TextKey } from '@mirai/contracts'
import { t } from '../settings/text'
import type { Icon } from '../Icon'

export type IconName = Parameters<typeof Icon>[0]['name']
export type ToolState = 'denied' | 'running' | 'completed' | 'failed' | 'interrupted' | 'unfinished'
export interface ToolItem { issue?:unknown; itemId: string; kind: 'tool'; name: string; input: unknown; state: ToolState; output?: string; outputBytes?: number
  truncated?: boolean; exitCode?: number; patch?: unknown; before?: string; parentId?: string; at: number }

type Category = 'read' | 'search' | 'run' | 'edit' | 'open' | 'web' | 'delegate' | 'other'
const words: Record<Category, { icon: IconName; doing: string; did: string; verb: string; one: string; many: string }> = {
  read: { icon: 'file', get doing(){return t('reading')}, get did(){return t('toolReadPast')}, get verb(){return t('toolReadVerb')}, get one(){return t('fileNoun')}, get many(){return t('filesNoun')} },
  search: { icon: 'search', get doing(){return t('fileSearchRunning')}, get did(){return t('fileSearchPast')}, get verb(){return t('fileSearchVerb')}, get one(){return t('time')}, get many(){return t('times')} },
  run: { icon: 'terminal', get doing(){return t('toolRunInProgress')}, get did(){return t('ran')}, get verb(){return t('toolRunVerb')}, get one(){return t('command')}, get many(){return t('commandsNoun')} },
  edit: { icon: 'edit', get doing(){return t('toolEditInProgress')}, get did(){return t('edited')}, get verb(){return t('toolEditVerb')}, get one(){return t('fileNoun')}, get many(){return t('filesNoun')} },
  open: { icon: 'globe', get doing(){return t('toolOpening')}, get did(){return t('opened')}, get verb(){return t('toolOpenVerb')}, get one(){return t('page')}, get many(){return t('pages')} },
  web: { icon: 'globe', get doing(){return t('webSearchRunning')}, get did(){return t('webSearchPast')}, get verb(){return t('webSearchVerb')}, get one(){return t('time')}, get many(){return t('times')} },
  delegate: { icon: 'tasks', get doing(){return t('delegating')}, get did(){return t('delegated')}, get verb(){return t('delegate')}, get one(){return t('task')}, get many(){return t('tasksNoun')} },
  other: { icon: 'code', get doing(){return t('using')}, get did(){return t('used')}, get verb(){return t('use')}, get one(){return t('toolNoun')}, get many(){return t('toolsNoun')} },
}

function field(input: unknown, key: string): string | undefined {
  const value = typeof input === 'object' && input !== null ? (input as Record<string, unknown>)[key] : undefined
  return typeof value === 'string' ? value : undefined
}

export const isMiraiFile = (name:string) => name==='mirai_file' || name==='mcp__mirai__mirai_file'

function category({ name, input }: Pick<ToolItem, 'name' | 'input'>): Category {
  if (name === 'Read') return 'read'
  if (name === 'Grep' || name === 'Glob') return 'search'
  if (name === 'Bash') return 'run'
  if (name === 'Edit' || name === 'MultiEdit' || name === 'Write') return 'edit'
  if (name === 'WebFetch') return 'open'
  if (name === 'WebSearch') return 'web'
  if (name === 'Task' || name === 'Agent') return 'delegate'
  if (isMiraiFile(name)) return field(input, 'operation') === 'write' ? 'edit' : 'read'
  return 'other'
}

/** A path inside the session folder, relative to it. */
export function relativePath(path: string, cwd: string) {
  const windows = /^[A-Za-z]:[\\/]|^\\\\/.test(cwd)
  const normalize = (value: string) => windows ? value.replaceAll('\\', '/') : value
  const root = normalize(cwd).replace(/\/+$/, '')
  const file = normalize(path)
  return root && file.startsWith(root + '/') ? file.slice(root.length + 1) : path
}

/**
 * The program a shell command runs: `bash -lc '…'` unwrapped; leading `NAME=value`, `(`, `cd x &&`, `env`, `sudo`
 * and `time` skipped.
 */
export function program(command: string) {
  let text = command.trim()
  const shell = /^(?:\S*\/)?(?:ba|z|da)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(text)
  if (shell) text = shell[2].trim()
  const words = text.match(/(?:[^\s'"()]|'[^']*'|"[^"]*")+|[()]/g) ?? []
  const name = (word: string) => word.replace(/^['"]|['"]$/g, '').split('/').pop() ?? ''
  let i = 0
  while (i < words.length) {
    const word = words[i], wrapper = name(word)
    if (word === '(' || /^[A-Za-z_]\w*=/.test(word)) i++
    else if (word === 'cd' && words[i + 2] === '&&') i += 3
    else if (wrapper === 'env' || wrapper === 'sudo' || wrapper === 'time') {
      i++
      // Their options, and the user or group sudo runs as.
      while (words[i]?.startsWith('-')) i += wrapper === 'sudo' && /^-[ugCDhpRrTt]$/.test(words[i]) ? 2 : 1
    } else break
  }
  return name(words[i] ?? words[0] ?? '') || command.trim()
}

/** The file a tool reads or writes, for opening it. */
export function toolPath(item: Pick<ToolItem, 'name' | 'input'>) {
  const kind = category(item)
  if (kind !== 'read' && kind !== 'edit') return undefined
  return field(item.input, 'file_path') ?? field(item.input, 'path')
}

function target(item: Pick<ToolItem, 'name' | 'input'>, kind: Category, cwd: string) {
  const { input } = item
  if (kind === 'read' || kind === 'edit') { const path = toolPath(item); return path ? relativePath(path, cwd) : '' }
  if (kind === 'search') return field(input, 'pattern') ?? ''
  if (kind === 'run') return program(field(input, 'command') ?? '')
  if (kind === 'open') { const url = field(input, 'url') ?? ''; try { return new URL(url).host } catch { return url } }
  if (kind === 'web') return field(input, 'query') ?? ''
  if (kind === 'delegate') return field(input, 'description') ?? ''
  const first = typeof input === 'object' && input !== null ? Object.values(input).find(v => typeof v === 'string') : undefined
  return typeof first === 'string' ? first : ''
}

/** Tool name without the MCP server prefix. */
export function toolName(name: string) { return name.replace(/^mcp__.+?__/, '').replace(/^mirai[_-](?=mirai_)/,'') }

const resourceLabels={
  mirai_list_sessions:'activityToolListSessions',mirai_session_status:'activityToolSessionStatus',
  mirai_session_history:'activityToolSessionHistory',mirai_send_message:'activityToolSendMessage',
  mirai_create_session:'activityToolCreateSession',mirai_list_terminals:'activityToolListTerminals',
  mirai_terminal:'activityToolTerminal',mirai_worktrees:'activityToolWorktrees',
} as const satisfies Record<string,TextKey>

function resourceTool(name:string) {
  const normalized=toolName(name)
  return Object.hasOwn(resourceLabels,normalized)?normalized as keyof typeof resourceLabels:undefined
}

const internalResourceFields=new Set(['id','sessionId','operationId','worktreeId','projectId','conversationId','environmentId','threadId'])

export function resourceToolInput(item:Pick<ToolItem,'name'|'input'>) {
  if(!resourceTool(item.name)||typeof item.input!=='object'||item.input===null)return item.input
  return Object.fromEntries(Object.entries(item.input).filter(([key])=>!internalResourceFields.has(key)))
}

export function resourceToolOutput(name:string,output:string) {
  if(!resourceTool(name))return output
  try {
    return JSON.stringify(JSON.parse(output),(key,value)=>internalResourceFields.has(key)?undefined:value,2)
  }catch{
    // A truncated JSON preview may end inside a value. Hide structural identifiers there too.
    return output.replace(/"(?:id|sessionId|operationId|worktreeId|projectId|conversationId|environmentId|threadId)"\s*:\s*"[^"\n]*(?:"|$)/g,'')
  }
}

/** Icon, verb and target of a tool row: gerund while running, past once done, "Falhou ao …" on error. */
export function toolLabel(item: Pick<ToolItem, 'name' | 'input' | 'state' | 'output'>, cwd: string) {
  const resource=resourceTool(item.name)
  if(resource){
    let title=field(item.input,'name')??field(item.input,'title')
    if(!title&&item.output){try{title=field(JSON.parse(item.output),'title')}catch{/* Output may be incomplete. */}}
    const label=t(resourceLabels[resource]),failed=item.state==='failed'
    return {icon:resource==='mirai_terminal'?'terminal' as const:'chat' as const,
      verb:item.state==='denied'?t('denied'):failed?t('namedToolFailed',label):label,target:title??'',failed}
  }
  const kind = category(item), w = words[kind], failed = item.state === 'failed'
  const name = toolName(item.name)
  const verb = item.state==='denied' ? t('denied') : kind === 'other' ? (failed ? t('namedToolFailed', name) : name)
    : failed ? t('toolActionFailed', w.verb) : item.state === 'completed' ? w.did : w.doing
  return { icon: w.icon, verb, target: target(item, kind, cwd), failed }
}

const isTool = (item: { kind: string }): item is ToolItem => item.kind === 'tool'

const interrupted = {
  read: ['interruptedFile', 'interruptedFilePlural'],
  edit: ['interruptedFile', 'interruptedFilePlural'],
  search: ['interruptedSearch', 'interruptedSearchPlural'],
  web: ['interruptedSearch', 'interruptedSearchPlural'],
  run: ['interruptedCommand', 'interruptedCommandPlural'],
  open: ['interruptedPage', 'interruptedPagePlural'],
  delegate: ['interruptedTask', 'interruptedTaskPlural'],
  other: ['interruptedTool', 'interruptedToolPlural'],
} as const satisfies Record<Category, readonly [TextKey, TextKey]>

/**
 * "Leu 3 arquivos, buscou 2 vezes e executou 1 comando": done calls in the past, failed ones as "falhou ao executar
 * 1 comando", the others as "1 comando interrompido"; while live, every clause in the gerund.
 */
export function runSentence(items: readonly { kind: string }[], live: boolean) {
  const counts = new Map<string, { kind: Category; state: 'done' | 'failed' | 'interrupted' | 'denied' | 'unfinished' | 'running'; count: number }>()
  for (const item of items.filter(isTool)) {
    const kind = category(item), state = item.state==='completed'?'done':item.state==='running'&&!live?'unfinished':item.state
    const entry = counts.get(state + kind) ?? { kind, state, count: 0 }
    entry.count++
    counts.set(state + kind, entry)
  }
  const order = { done: 0, running: 1, failed: 2, interrupted: 3, denied: 4, unfinished: 5 }
  const clauses = [...counts.values()].sort((a, b) => order[a.state] - order[b.state]).map(({ kind, state, count }, i) => {
    const w = words[kind], noun = count === 1 ? w.one : w.many
    if(state==='denied')return t(count===1?'toolDeniedOne':'toolDeniedMany',count)
    if(state==='unfinished')return t(count===1?'toolUnfinishedOne':'toolUnfinishedMany',count)
    if (state === 'interrupted') return t(interrupted[kind][count === 1 ? 0 : 1], count)
    const verb = state === 'failed' ? t('toolActionFailed', w.verb) : state==='running' ? w.doing : w.did
    return `${i ? verb.toLowerCase() : verb} ${count} ${noun}`
  })
  return formats().list.format(clauses)
}

/** "14 s", "1 min 12 s", "1 h 3 min". */
export function duration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`
}
