import {locale} from '../settings/locale'
import { t } from '../settings/text'
import type { Icon } from '../Icon'

export type IconName = Parameters<typeof Icon>[0]['name']
export type ToolState = 'running' | 'completed' | 'failed' | 'interrupted' | 'unfinished'
export interface ToolItem { itemId: string; kind: 'tool'; name: string; input: unknown; state: ToolState; output?: string; outputBytes?: number
  truncated?: boolean; exitCode?: number; patch?: unknown; before?: string; parentId?: string; at: number }

type Category = 'read' | 'search' | 'run' | 'edit' | 'open' | 'web' | 'delegate' | 'other'
const words: Record<Category, { icon: IconName; doing: string; did: string; verb: string; one: string; many: string }> = {
  read: { icon: 'file', get doing(){return t("Lendo")}, get did(){return t("Leu")}, get verb(){return t("ler")}, get one(){return t("arquivo")}, get many(){return t("arquivos")} },
  search: { icon: 'search', get doing(){return t("Buscando")}, get did(){return t("Buscou")}, get verb(){return t("buscar")}, get one(){return t("vez")}, get many(){return t("vezes")} },
  run: { icon: 'terminal', get doing(){return t("Executando")}, get did(){return t("Executou")}, get verb(){return t("executar")}, get one(){return t("comando")}, get many(){return t("comandos")} },
  edit: { icon: 'edit', get doing(){return t("Editando")}, get did(){return t("Editou")}, get verb(){return t("editar")}, get one(){return t("arquivo")}, get many(){return t("arquivos")} },
  open: { icon: 'globe', get doing(){return t("Abrindo")}, get did(){return t("Abriu")}, get verb(){return t("abrir")}, get one(){return t("página")}, get many(){return t("páginas")} },
  web: { icon: 'globe', get doing(){return t("Pesquisando")}, get did(){return t("Pesquisou")}, get verb(){return t("pesquisar")}, get one(){return t("vez")}, get many(){return t("vezes")} },
  delegate: { icon: 'tasks', get doing(){return t("Delegando")}, get did(){return t("Delegou")}, get verb(){return t("delegar")}, get one(){return t("tarefa")}, get many(){return t("tarefas")} },
  other: { icon: 'code', get doing(){return t("Usando")}, get did(){return t("Usou")}, get verb(){return t("usar")}, get one(){return t("ferramenta")}, get many(){return t("ferramentas")} },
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
  const root = cwd.replace(/\/+$/, '')
  return root && path.startsWith(root + '/') ? path.slice(root.length + 1) : path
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
export function toolName(name: string) { return name.replace(/^mcp__.+?__/, '') }

/** Icon, verb and target of a tool row: gerund while running, past once done, "Falhou ao …" on error. */
export function toolLabel(item: Pick<ToolItem, 'name' | 'input' | 'state'>, cwd: string) {
  const kind = category(item), w = words[kind], failed = item.state === 'failed'
  const name = toolName(item.name)
  const verb = kind === 'other' ? (failed ? t("Falhou ao usar {0}", name) : name)
    : failed ? t("Falhou ao {0}", w.verb) : item.state === 'completed' ? w.did : w.doing
  return { icon: w.icon, verb, target: target(item, kind, cwd), failed }
}

const isTool = (item: { kind: string }): item is ToolItem => item.kind === 'tool'

/** Nouns of these categories are feminine: "1 página interrompida". */
const feminine: Category[] = ['search', 'open', 'web', 'delegate', 'other']

/**
 * "Leu 3 arquivos, buscou 2 vezes e executou 1 comando": done calls in the past, failed ones as "falhou ao executar
 * 1 comando", the others as "1 comando interrompido"; while live, every clause in the gerund.
 */
export function runSentence(items: readonly { kind: string }[], live: boolean) {
  const counts = new Map<string, { kind: Category; state: 'done' | 'failed' | 'interrupted'; count: number }>()
  for (const item of items.filter(isTool)) {
    const kind = category(item), state = live || item.state === 'completed' ? 'done' : item.state === 'failed' ? 'failed' : 'interrupted'
    const entry = counts.get(state + kind) ?? { kind, state, count: 0 }
    entry.count++
    counts.set(state + kind, entry)
  }
  const order = { done: 0, failed: 1, interrupted: 2 }
  const clauses = [...counts.values()].sort((a, b) => order[a.state] - order[b.state]).map(({ kind, state, count }, i) => {
    const w = words[kind], noun = count === 1 ? w.one : w.many
    if (state === 'interrupted' && locale()==='en') return `${count} interrupted ${noun}`
    if (state === 'interrupted') return `${count} ${noun} ${feminine.includes(kind) ? 'interrompida' : 'interrompido'}${count === 1 ? '' : 's'}`
    const verb = state === 'failed' ? t("Falhou ao {0}", w.verb) : live ? w.doing : w.did
    return `${i ? verb.toLowerCase() : verb} ${count} ${noun}`
  })
  return clauses.length > 1 ? `${clauses.slice(0, -1).join(', ')}${locale()==='en'?' and ':' e '}${clauses.at(-1)}` : clauses[0] ?? ''
}

/** "14 s", "1 min 12 s", "1 h 3 min". */
export function duration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`
}
